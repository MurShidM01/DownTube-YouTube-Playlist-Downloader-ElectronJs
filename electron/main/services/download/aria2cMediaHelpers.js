const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { getJsRuntimeArgs, runYtDlpWithFallback } = require('../ytdlpRuntime');
const { getProxyArgs } = require('../proxyService');
const { convertOne } = require('../conversion/videoToAudioService');
const { convertTo3gp } = require('../conversion/videoTo3gpService');

function cleanupTempFiles(tempPaths) {
    for (const filePath of tempPaths || []) {
        try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch {}
        try { if (fs.existsSync(`${filePath}.aria2`)) fs.unlinkSync(`${filePath}.aria2`); } catch {}
    }
}

/** Resolve the output filename from yt-dlp (--print filename). */
async function resolveOutputFilename(ytdlpPath, url, pattern, isMp3, cookiesArgs, is3gp = false) {
    const args = [
        '--print', 'filename',
        '--no-playlist',
        '-o', pattern,
        '--no-cache-dir',
        ...getJsRuntimeArgs(),
        ...(cookiesArgs || []),
        ...getProxyArgs(),
        url
    ];
    try {
        const { code, stdout } = await runYtDlpWithFallback(ytdlpPath, args, {
            timeoutMs: 60000,
            inactivityMs: 45000
        });
        if (code === 0 && stdout.trim()) {
            const line = stdout.trim().split(/\r?\n/).find((l) => l.trim()) || '';
            const safe = path.basename(line.trim());
            if (safe) return path.join(path.dirname(pattern), safe);
        }
    } catch (error) {
        console.warn('[aria2cDownloader] resolveOutputFilename failed:', error.message);
    }
    return path.join(path.dirname(pattern), `download-${Date.now()}${isMp3 ? '.mp3' : is3gp ? '.3gp' : '.mp4'}`);
}

/** Merge separate DASH video + audio streams into one container with ffmpeg. */
function mergeWithFfmpeg({ videoPath, audioPath, outputPath, ffmpegLoc }) {
    return new Promise((resolve, reject) => {
        if (!ffmpegLoc) {
            reject(new Error('FFmpeg is not available for merging audio and video.'));
            return;
        }
        const args = [
            '-y', '-nostdin',
            '-i', videoPath,
            '-i', audioPath,
            '-c', 'copy',
            '-movflags', '+faststart',
            outputPath
        ];
        const proc = spawn(ffmpegLoc, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
        let stderrText = '';
        let settled = false;
        const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            try { proc.kill(); } catch {}
            reject(new Error('ffmpeg merge timed out'));
        }, 10 * 60 * 1000);
        proc.stderr.on('data', (d) => { stderrText += d.toString(); });
        proc.on('close', (code) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (code !== 0) {
                reject(new Error(`ffmpeg merge failed (${code}): ${stderrText.split('\n').slice(-3).join(' ')}`));
                return;
            }
            resolve(outputPath);
        });
        proc.on('error', (err) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(new Error(`ffmpeg merge failed to start: ${err.message}`));
        });
    });
}

/** Convert a downloaded audio file to MP3 with the shared converter. */
async function postProcessAudio({ inputPath, outputPath, downloadDir, bitrateKbps }) {
    await convertOne({
        inputPath,
        outputDir: downloadDir,
        outputPath,
        format: 'mp3',
        bitrateKbps
    });
    try { if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath); } catch {}
    return outputPath;
}

/** Transcode a downloaded video into a keypad-friendly 3GP file. */
async function postProcess3gp({ inputPath, outputPath }) {
    await convertTo3gp({ inputPath, outputPath });
    try { if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath); } catch {}
    return outputPath;
}

/**
 * Turn completed aria2c temp stream(s) into the final file:
 * MP3 -> audio conversion, MP4 -> merge/rename, 3GP -> merge/rename + transcode.
 */
async function finalizeAria2cOutput({
    isMp3, is3gp, format, id, url, requestedTitle, base,
    videoPath, audioPath, audioGid, finalPath, videoOutputPath, tempPaths,
    downloadDir, ffmpegLoc, bitrateKbps, broadcast
}) {
    const meta = { id, url, format, title: requestedTitle || base, path: finalPath };
    if (isMp3) {
        broadcast('download-progress', { id, phase: 'converting', convertPercent: 0, percent: 100 });
        const outputPath = await postProcessAudio({
            inputPath: videoPath,
            outputPath: finalPath,
            downloadDir,
            bitrateKbps
        });
        broadcast('download-progress', { id, phase: 'converting', convertPercent: 100, percent: 100 });
        return outputPath;
    }
    if (audioGid) {
        if (!fs.existsSync(videoPath) || !fs.existsSync(audioPath)) {
            throw new Error('Downloaded stream files are missing');
        }
        broadcast('download-progress', { ...meta, phase: 'merging', percent: 100 });
        await mergeWithFfmpeg({ videoPath, audioPath, outputPath: videoOutputPath, ffmpegLoc });
        cleanupTempFiles(tempPaths);
    } else {
        if (!fs.existsSync(videoPath)) throw new Error('Downloaded file not found');
        if (fs.existsSync(videoOutputPath)) fs.unlinkSync(videoOutputPath);
        fs.renameSync(videoPath, videoOutputPath);
    }
    if (is3gp) {
        broadcast('download-progress', { ...meta, phase: 'converting', percent: 100, indeterminate: true });
        const outputPath = await postProcess3gp({ inputPath: videoOutputPath, outputPath: finalPath });
        broadcast('download-progress', { ...meta, phase: 'converting', convertPercent: 100, percent: 100, indeterminate: false });
        return outputPath;
    }
    return finalPath;
}

function formatSize(bytes) {
    const mb = bytes / 1024 / 1024;
    if (mb < 1) return `${(bytes / 1024).toFixed(1)}KiB`;
    return `${mb.toFixed(1)}MiB`;
}

function formatBytesPerSec(bps) {
    const mbps = bps / 1024 / 1024;
    if (mbps < 1) return `${(bps / 1024).toFixed(1)}KiB/s`;
    return `${mbps.toFixed(1)}MiB/s`;
}

function formatEta(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return '';
    if (seconds > 99 * 3600) return '>99h';
    if (seconds >= 3600) {
        const h = Math.floor(seconds / 3600);
        return `${h}h${Math.floor((seconds % 3600) / 60).toString().padStart(2, '0')}m`;
    }
    return `${Math.floor(seconds / 60)}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`;
}

module.exports = {
    cleanupTempFiles,
    resolveOutputFilename,
    mergeWithFfmpeg,
    postProcessAudio,
    postProcess3gp,
    finalizeAria2cOutput,
    formatSize,
    formatBytesPerSec,
    formatEta
};
