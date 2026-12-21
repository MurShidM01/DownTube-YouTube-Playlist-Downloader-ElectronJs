const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { getCookiesArgs } = require('../settingsService');
const { findExecutable } = require('../dependencyService');
const { getYtDlpEnv, isBotCheckError, getYoutubeFallbackArgs, withExtraArgsBeforeUrl } = require('../ytdlpRuntime');
const { addHistoryEntry, saveHistory } = require('../historyService');
const { broadcast } = require('../../utils/broadcast');
const { buildYtDlpArgs } = require('./argsBuilder');
const { createProgressParser } = require('./progressParser');
const { cleanupResidualFiles, cleanupDownloadArtifacts } = require('./cleanup');
const { convertTo3gp } = require('../conversion/videoTo3gpService');
const {
    activeDownloads,
    downloadProcesses,
    terminationReasons,
    ytdlpDownloads,
    cancelledBeforeStart,
    cancelledDownloads
} = require('./downloadState');

function buildYtDlpState({ id, url, format, outDir, webContents, quality, abrKbps, playlistStart, playlistEnd, downloadDir }) {
    const ytdlpPath = findExecutable(process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
    const ffmpegLoc = findExecutable(process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
    const cookiesArgs = getCookiesArgs();
    const outputPattern = path.join(downloadDir, '%(title)s.%(ext)s').replace(/\\/g, '/');
    const { isMp3, is3gp, args } = buildYtDlpArgs({
        url, format, outputPattern, ffmpegLoc, quality, abrKbps, playlistStart, playlistEnd, cookiesArgs
    });
    return {
        id, url, format, downloadDir,
        isMp3, is3gp,
        hasCookies: cookiesArgs.length > 0,
        usedFallbackClients: false,
        ytdlpPath,
        args,
        env: getYtDlpEnv(),
        parser: createProgressParser({ id, url, format, webContents, activeDownloads, broadcast }),
        stderrOutput: ''
    };
}

/**
 * Transcode each downloaded .mp4 into a keypad-friendly .3gp file and remove
 * the intermediate .mp4. Broadcasts converting progress so the UI stays live.
 */
async function transcodeEntriesTo3gp(state, obj, entries, st) {
    const outputs = [];
    const title = obj?.title || (entries[0] ? path.parse(entries[0]).name : 'download');
    const isCancelled = () => cancelledDownloads.has(state.id) || cancelledBeforeStart.has(state.id);
    const emit = (payload) => {
        if (isCancelled()) return;
        const current = activeDownloads.get(state.id) || obj || {};
        activeDownloads.set(state.id, { ...current, ...payload, id: state.id, url: state.url, format: state.format });
        broadcast('download-progress', { id: state.id, url: state.url, format: state.format, ...payload });
    };
    const cancelledError = () => {
        const err = new Error('Download cancelled');
        err.cancelled = true;
        return err;
    };
    try {
        for (const dest of entries) {
            if (isCancelled()) throw cancelledError();
            const parsed = path.parse(dest);
            const base = parsed.name.replace(/\.f\d+$/i, '');
            const outPath = path.join(parsed.dir, `${base}.3gp`);
            emit({ title: title || base, path: outPath, phase: 'converting', indeterminate: true, percent: 100 });
            await convertTo3gp({ inputPath: dest, outputPath: outPath });
            if (isCancelled()) {
                try { if (fs.existsSync(outPath)) fs.unlinkSync(outPath); } catch {}
                throw cancelledError();
            }
            try { if (fs.existsSync(dest)) fs.unlinkSync(dest); } catch {}
            emit({ title: title || base, path: outPath, phase: 'converting', convertPercent: 100, percent: 100, indeterminate: false });
            outputs.push(outPath);
        }
        return outputs;
    } catch (error) {
        for (const outPath of outputs) {
            try { if (fs.existsSync(outPath)) fs.unlinkSync(outPath); } catch {}
        }
        throw error;
    }
}

function mapError(stderrOutput, hasCookies, code) {
    if (!stderrOutput) return `yt-dlp exited with code ${code}`;
    if (/only images are available/i.test(stderrOutput) || /requested format is not available/i.test(stderrOutput)) {
        return 'No downloadable format found for this video. It may be a live stream, a premiere that has not started, or a region/account-restricted track.';
    }
    if (/private video/i.test(stderrOutput)) return 'This is a private video and cannot be downloaded.';
    if (/video unavailable/i.test(stderrOutput)) return 'Video is unavailable.';
    if (/This video is only available for download with cookies/i.test(stderrOutput)) {
        return 'This video requires cookies. Add cookies in Settings to continue.';
    }
    if (/copyright|content is not available on this/i.test(stderrOutput)) {
        return 'Video cannot be downloaded due to copyright restrictions.';
    }
    if (/network|connection|timeout|WinError 10054|WinError 10060|WinError 10061/i.test(stderrOutput)) {
        return 'Network error. Please check your internet connection.';
    }
    if (/sign in/i.test(stderrOutput)) {
        return hasCookies
            ? 'This video requires signing in to YouTube. Your cookies may be expired. Refresh them in Settings.'
            : 'This video requires signing in to YouTube. Add cookies in Settings to continue.';
    }
    if (/age.restricted/i.test(stderrOutput)) return 'This video is age-restricted and cannot be downloaded.';
    if (/WinError 2/i.test(stderrOutput)) {
        return 'File system error: could not write to output folder. Check folder permissions and available disk space.';
    }
    const errorLines = stderrOutput.split('\n').filter((l) => /error|traceback|exception/i.test(l) && l.trim().length > 0);
    if (errorLines.length > 0) return errorLines[errorLines.length - 1].trim().substring(0, 200);
    const lastLine = stderrOutput.split('\n').filter((l) => l.trim()).pop();
    return lastLine ? lastLine.trim().substring(0, 200) : `yt-dlp exited with code ${code}`;
}

function cleanupFailedYtDlp(state, obj) {
    try {
        const st = state.parser.getState();
        const reference = st.currentFinalDest || st.currentDest || obj?.path || '';
        const parsed = reference ? path.parse(reference) : null;
        const baseName = parsed ? parsed.name.replace(/\.f\d+$/i, '') : null;
        cleanupDownloadArtifacts({
            downloadDir: state.downloadDir,
            destPath: st.currentDest || obj?.path || '',
            baseName,
            includeFinal: false
        });
    } catch {}
}

function launchYtDlpProcess(state, isResume) {
    const runArgs = isResume ? [...state.args, '-c'] : state.args;
    let child;
    try {
        child = spawn(state.ytdlpPath, runArgs, {
            stdio: ['ignore', 'pipe', 'pipe'],
            env: state.env,
            windowsHide: true
        });
    } catch (error) {
        const rec = ytdlpDownloads.get(state.id);
        if (rec) {
            ytdlpDownloads.delete(state.id);
            rec.reject(new Error(`Failed to start yt-dlp: ${error.message}`));
        }
        return;
    }
    if (isResume) state.stderrOutput = '';
    downloadProcesses.set(state.id, child);

    child.stdout.on('data', (data) => {
        if (process.env.DT_LOG_PROGRESS === '1') {
            const out = data?.toString?.() || '';
            if (out.trim()) console.log('[yt-dlp-stdout]', out.replace(/\r/g, '\\r'));
        }
        state.parser.parse(data);
    });
    child.stderr.on('data', (data) => {
        const text = data?.toString?.() || '';
        if (process.env.DT_LOG_PROGRESS === '1') {
            if (text.trim()) console.log('[yt-dlp-stderr]', text.replace(/\r/g, '\\r'));
        }
        state.stderrOutput += text;
        state.parser.parse(data);
    });
    child.on('error', (err) => {
        if (downloadProcesses.get(state.id) === child) downloadProcesses.delete(state.id);
        const rec = ytdlpDownloads.get(state.id);
        if (rec) {
            ytdlpDownloads.delete(state.id);
            const obj = activeDownloads.get(state.id);
            activeDownloads.delete(state.id);
            cleanupFailedYtDlp(state, obj);
            rec.reject(new Error(`Failed to start yt-dlp: ${err.message}`));
        }
    });
    child.on('close', async (code) => {
        if (downloadProcesses.get(state.id) === child) downloadProcesses.delete(state.id);
        const reason = terminationReasons.get(state.id);

        if (reason === 'cancelled') {
            terminationReasons.delete(state.id);
            const rec = ytdlpDownloads.get(state.id);
            if (rec) {
                ytdlpDownloads.delete(state.id);
                rec.resolve({ cancelled: true });
            }
            activeDownloads.delete(state.id);
            return;
        }
        if (reason === 'paused') {
            terminationReasons.delete(state.id);
            return;
        }

        const rec = ytdlpDownloads.get(state.id);
        if (code !== 0 && rec && !state.usedFallbackClients && isBotCheckError(state.stderrOutput)) {
            // YouTube bot-check blocked the default clients — retry once with
            // the web_embedded fallback client before surfacing an error.
            state.usedFallbackClients = true;
            state.args = withExtraArgsBeforeUrl(state.args, getYoutubeFallbackArgs());
            state.stderrOutput = '';
            launchYtDlpProcess(state, false);
            return;
        }
        if (rec) ytdlpDownloads.delete(state.id);
        const obj = activeDownloads.get(state.id);
        if (obj) activeDownloads.delete(state.id);

        if (code === 0) {
            const st = state.parser.finish();
            let entries = Array.from(st.completedDests);
            if (state.is3gp) {
                // Parser intentionally never committed the intermediate .mp4.
                entries = st.currentDest ? [st.currentDest] : (st.finalDest ? [st.finalDest] : (obj?.path ? [obj.path] : []));
            } else if (entries.length === 0) {
                if (st.finalDest) entries = [st.finalDest];
                else if (obj?.path) entries = [obj.path];
            }
            if (state.is3gp) {
                try {
                    entries = await transcodeEntriesTo3gp(state, obj, entries, st);
                } catch (error) {
                    activeDownloads.delete(state.id);
                    cleanupFailedYtDlp(state, obj);
                    if (error?.cancelled) rec?.resolve({ cancelled: true });
                    else rec?.reject(new Error(`3GP conversion failed: ${error.message}`));
                    return;
                }
                activeDownloads.delete(state.id);
            }
            const when = Date.now();
            for (const dest of entries) {
                const parsed = path.parse(dest);
                let size = st.lastSize;
                if (state.is3gp) {
                    try { size = fs.statSync(dest).size; } catch {}
                }
                addHistoryEntry({
                    title: parsed?.name || obj?.title || 'download',
                    path: dest,
                    format: state.format,
                    size,
                    completedAt: when,
                    url: state.url
                });
                try { cleanupResidualFiles(parsed.name, path.dirname(dest)); } catch {}
            }
            if (entries.length) saveHistory();
            const completed = entries.length || 1;
            const totalItems = st.totalItems || completed;
            rec?.resolve({
                totalItems,
                completed,
                finalDest: state.is3gp ? entries[entries.length - 1] : (st.finalDest || entries[entries.length - 1])
            });
        } else {
            cleanupFailedYtDlp(state, obj);
            const errorMsg = mapError(state.stderrOutput, state.hasCookies, code);
            rec?.reject(new Error(errorMsg));
        }
    });
}

function downloadWithYtDlp(params) {
    return new Promise((resolve, reject) => {
        let state;
        try {
            state = buildYtDlpState(params);
        } catch (error) {
            reject(error);
            return;
        }
        ytdlpDownloads.set(state.id, { state, resolve, reject });
        launchYtDlpProcess(state, false);
    });
}

module.exports = {
    downloadWithYtDlp,
    launchYtDlpProcess
};
