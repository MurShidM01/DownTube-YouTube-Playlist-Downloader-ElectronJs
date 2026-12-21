const fs = require('fs');
const path = require('path');
const { getCookiesArgs } = require('../settingsService');
const { findExecutable } = require('../dependencyService');
const { addHistoryEntry, saveHistory } = require('../historyService');
const { broadcast } = require('../../utils/broadcast');
const {
    removeDownload: aria2cRemove,
    getStatus: aria2cStatus,
    addDownload: aria2cAdd,
    resolveMediaUrl
} = require('../aria2cService');
const {
    activeDownloads,
    aria2cGids,
    cancelledBeforeStart,
    cancelledDownloads
} = require('./downloadState');
const { cleanupDownloadArtifacts } = require('./cleanup');
const {
    cleanupTempFiles,
    resolveOutputFilename,
    finalizeAria2cOutput,
    formatSize,
    formatBytesPerSec,
    formatEta
} = require('./aria2cMediaHelpers');

const POLL_INTERVAL_MS = 1500;
const INACTIVITY_MS = 5 * 60 * 1000;

function isCancelled(id) {
    return cancelledDownloads.has(id) || cancelledBeforeStart.has(id);
}

function cancelledError() {
    const err = new Error('Download cancelled');
    err.cancelled = true;
    return err;
}

async function removeGids(gids) {
    for (const gid of gids || []) {
        try { await aria2cRemove(gid); } catch {}
    }
}

async function startAria2cDownload({ id, url, format, outDir, webContents, quality, abrKbps, playlistStart, playlistEnd, downloadDir, requestedTitle }) {
    const ytdlpPath = findExecutable(process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
    const ffmpegLoc = findExecutable(process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
    const cookiesArgs = getCookiesArgs();
    const normalizedFormat = String(format || 'mp4').toLowerCase();
    const isMp3 = normalizedFormat === 'mp3';
    const is3gp = normalizedFormat === '3gp';

    if (isCancelled(id)) throw cancelledError();
    const { urls } = await resolveMediaUrl({ ytdlpPath, url, format, quality, abrKbps, cookiesArgs });
    if (isCancelled(id)) throw cancelledError();

    const outputPattern = path.join(downloadDir, '%(title)s.%(ext)s').replace(/\\/g, '/');
    const outName = await resolveOutputFilename(ytdlpPath, url, outputPattern, isMp3, cookiesArgs, is3gp);
    if (isCancelled(id)) throw cancelledError();

    const dir = path.dirname(outName);
    let base = path.basename(outName).replace(/\.f\d+(\.\w+)$/, '$1');
    base = base.replace(/\.[^.]+$/, '');
    const finalPath = path.join(dir, base + (isMp3 ? '.mp3' : is3gp ? '.3gp' : '.mp4'));
    // 3GP downloads/merges into an intermediate .mp4, then transcodes to .3gp.
    const videoOutputPath = is3gp ? path.join(dir, base + '.mp4') : finalPath;

    const headers = [
        'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept: */*',
        'Accept-Language: en-US,en;q=0.9',
        'Origin: https://www.youtube.com'
    ];
    const addStream = (uri, out) => aria2cAdd({
        uri, dir, out, name: requestedTitle || base, referer: url, headers
    });

    const videoTmpName = isMp3 ? `${base}.aria2s` : `${base}.aria2v`;
    const audioTmpName = `${base}.aria2a`;
    const videoPath = path.join(dir, videoTmpName);
    const audioPath = path.join(dir, audioTmpName);
    const tempPaths = urls[1] && !isMp3 ? [videoPath, audioPath] : [videoPath];

    let videoGid;
    try {
        videoGid = (await addStream(urls[0], videoTmpName)).gid;
    } catch (error) {
        throw new Error(`aria2c failed to start video stream: ${error.message}`);
    }
    aria2cGids.set(id, { gids: [videoGid], isRpc: true, tempPaths });

    let audioGid = null;
    if (urls[1] && !isMp3) {
        try {
            audioGid = (await addStream(urls[1], audioTmpName)).gid;
            aria2cGids.set(id, { gids: [videoGid, audioGid], isRpc: true, tempPaths });
        } catch (error) {
            await removeGids([videoGid]);
            aria2cGids.delete(id);
            cleanupTempFiles(tempPaths);
            throw new Error(`aria2c failed to start audio stream: ${error.message}`);
        }
    }

    if (isCancelled(id)) {
        const info = aria2cGids.get(id);
        await removeGids(info?.gids || []);
        aria2cGids.delete(id);
        cleanupTempFiles(tempPaths);
        throw cancelledError();
    }

    const current = activeDownloads.get(id) || {};
    activeDownloads.set(id, {
        ...current,
        id,
        url,
        format,
        title: requestedTitle || base,
        path: finalPath,
        phase: 'downloading'
    });

    return new Promise((resolve, reject) => {
        let settled = false;
        let pollId = null;
        let inactivityTimer = null;
        let lastCompletedLength = -1;

        const clearTimers = () => {
            if (pollId) clearInterval(pollId);
            if (inactivityTimer) clearTimeout(inactivityTimer);
            pollId = null;
            inactivityTimer = null;
        };

        const settle = (err, result) => {
            if (settled) return;
            settled = true;
            clearTimers();
            aria2cGids.delete(id);
            activeDownloads.delete(id);
            if (err) reject(err);
            else resolve(result);
        };

        const resetInactivity = () => {
            if (inactivityTimer) clearTimeout(inactivityTimer);
            inactivityTimer = setTimeout(async () => {
                if (settled) return;
                const gids = getGids(id);
                await removeGids(gids);
                cleanupTempFiles(tempPaths);
                cleanupDownloadArtifacts({ downloadDir, destPath: finalPath, baseName: base, includeFinal: false });
                settle(new Error('aria2c download stalled (no progress)'));
            }, INACTIVITY_MS);
        };

        const getGids = () => {
            const info = aria2cGids.get(id);
            if (!info) return [];
            return Array.isArray(info.gids) ? info.gids : [];
        };

        resetInactivity();

        pollId = setInterval(async () => {
            if (settled) return;
            if (isCancelled(id)) {
                cleanupTempFiles(tempPaths);
                settle(null, { cancelled: true });
                return;
            }

            let v;
            let a;
            try {
                v = await aria2cStatus(videoGid);
                if (audioGid) a = await aria2cStatus(audioGid);
            } catch (error) {
                if (isCancelled(id)) {
                    cleanupTempFiles(tempPaths);
                    settle(null, { cancelled: true });
                } else {
                    cleanupTempFiles(tempPaths);
                    settle(new Error(`aria2c RPC error: ${error.message}`));
                }
                return;
            }
            if (settled) return;
            if (isCancelled(id)) {
                cleanupTempFiles(tempPaths);
                settle(null, { cancelled: true });
                return;
            }

            const paused = v.status === 'paused' || (a && a.status === 'paused');
            if (paused) {
                resetInactivity();
                return;
            }

            const totalLength = (v.totalLength || 0) + (a?.totalLength || 0);
            const completedLength = (v.completedLength || 0) + (a?.completedLength || 0);
            const downloadSpeed = (v.downloadSpeed || 0) + (a?.downloadSpeed || 0);
            const percent = totalLength > 0 ? Math.round((completedLength / totalLength) * 100) : 0;
            const remaining = totalLength - completedLength;
            const eta = (downloadSpeed >= 10240 && remaining > 0) ? formatEta(remaining / downloadSpeed) : '';
            const size = totalLength > 0 ? formatSize(totalLength) : '';
            const speed = downloadSpeed > 0 ? formatBytesPerSec(downloadSpeed) : '';

            if (completedLength !== lastCompletedLength) {
                lastCompletedLength = completedLength;
                resetInactivity();
            }

            const obj = activeDownloads.get(id) || {};
            activeDownloads.set(id, {
                ...obj,
                percent,
                size,
                speed,
                eta,
                phase: 'downloading',
                indeterminate: !totalLength
            });
            broadcast('download-progress', {
                id,
                url,
                format,
                title: requestedTitle || base,
                path: finalPath,
                percent,
                size,
                speed,
                eta,
                phase: 'downloading',
                indeterminate: !totalLength
            });

            const vErr = v.status === 'error';
            const aErr = a && a.status === 'error';
            if (vErr || aErr) {
                cleanupTempFiles(tempPaths);
                settle(new Error((vErr ? v.errorMessage : a?.errorMessage) || 'aria2c download error'));
                return;
            }

            const vDone = v.status === 'complete';
            const aDone = !audioGid || a.status === 'complete';
            if (vDone && aDone) {
                if (pollId) clearInterval(pollId);
                if (inactivityTimer) clearTimeout(inactivityTimer);
                pollId = null;
                inactivityTimer = null;
                aria2cGids.delete(id);

                if (isCancelled(id)) {
                    cleanupTempFiles(tempPaths);
                    settle(null, { cancelled: true });
                    return;
                }

                try {
                    const outputPath = await finalizeAria2cOutput({
                        isMp3, is3gp, format, id, url, requestedTitle, base,
                        videoPath, audioPath, audioGid, finalPath, videoOutputPath, tempPaths,
                        downloadDir, ffmpegLoc, bitrateKbps: abrKbps, broadcast
                    });
                    if (isCancelled(id)) {
                        cleanupTempFiles(tempPaths);
                        cleanupDownloadArtifacts({ downloadDir, destPath: outputPath, baseName: base, includeFinal: true });
                        settle(null, { cancelled: true });
                        return;
                    }
                    if (!fs.existsSync(outputPath)) throw new Error('Downloaded file not found');

                    addHistoryEntry({
                        title: requestedTitle || base,
                        path: outputPath,
                        format,
                        completedAt: Date.now(),
                        url
                    });
                    saveHistory();
                    settle(null, { totalItems: 1, completed: 1, finalDest: outputPath });
                } catch (error) {
                    cleanupTempFiles(tempPaths);
                    cleanupDownloadArtifacts({ downloadDir, destPath: finalPath, baseName: base, includeFinal: true });
                    settle(new Error(`Failed to finalize download: ${error.message}`));
                }
            }
        }, POLL_INTERVAL_MS);
    });
}

module.exports = {
    startAria2cDownload,
    formatSize,
    formatBytesPerSec,
    formatEta
};
