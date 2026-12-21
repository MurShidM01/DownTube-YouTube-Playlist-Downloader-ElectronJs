const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ErrorHandler = require('../errorHandler');
const { getSettings, getDefaultOutputDir } = require('../settingsService');
const { daemonPort, pauseDownload: aria2cPause, unpauseDownload: aria2cUnpause, removeDownload: aria2cRemove } = require('../aria2cService');
const { broadcast } = require('../../utils/broadcast');
const { cleanupDownloadArtifacts } = require('./cleanup');
const downloadStore = require('./downloadStore');
const { withConcurrency } = require('./concurrency');
const { startAria2cDownload } = require('./aria2cDownloader');
const { downloadWithYtDlp, launchYtDlpProcess } = require('./ytdlpDownloader');
const { createBatchOperations } = require('./batchOperations');
const {
    activeDownloads,
    downloadProcesses,
    terminationReasons,
    aria2cGids,
    ytdlpDownloads,
    cancelledBeforeStart,
    cancelledDownloads,
    getAria2cGids
} = require('./downloadState');

function getActiveDownloads() {
    return Array.from(activeDownloads.values());
}

function killProcessTree(child) {
    try {
        if (process.platform === 'win32') {
            spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        } else {
            child.kill('SIGKILL');
        }
    } catch {}
}

function baseNameFromPath(filePath) {
    if (!filePath) return '';
    return path.parse(filePath).name.replace(/\.f\d+$/i, '');
}

function cleanupAria2cTempPaths(tempPaths, downloadDir, destPath, baseName) {
    for (const filePath of tempPaths || []) {
        try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch {}
        try { if (fs.existsSync(`${filePath}.aria2`)) fs.unlinkSync(`${filePath}.aria2`); } catch {}
    }
    cleanupDownloadArtifacts({ downloadDir, destPath, baseName, includeFinal: true });
}

// -------- Pause / Resume --------

async function pauseDownload(id, reason = 'user') {
    const obj = activeDownloads.get(id);
    if (!obj) return { ok: false, message: 'Download not found' };
    if (obj.paused) return { ok: true };

    const gids = getAria2cGids(id);
    if (gids.length > 0) {
        let anyPaused = false;
        for (const gid of gids) {
            try {
                await aria2cPause(gid);
                anyPaused = true;
            } catch (error) {
                console.warn(`[DownloadManager] aria2 pause ${gid} failed:`, error.message);
            }
        }
        if (!anyPaused) return { ok: false, message: 'Failed to pause download' };
        activeDownloads.set(id, { ...obj, paused: true, pausedReason: reason });
        broadcast('download-paused', { id, reason });
        return { ok: true };
    }

    const child = downloadProcesses.get(id);
    if (!child) {
        return { ok: false, message: obj.pendingItem ? 'Download is not running yet' : 'Download is not pausable' };
    }
    terminationReasons.set(id, 'paused');
    killProcessTree(child);
    activeDownloads.set(id, { ...obj, paused: true, pausedReason: reason });
    broadcast('download-paused', { id, reason });
    return { ok: true };
}

async function resumeDownload(id) {
    const restored = activeDownloads.get(id);
    if (restored && restored.pausedReason === 'restored' && restored.pendingItem) {
        const item = restored.pendingItem;
        activeDownloads.set(id, { ...restored, paused: false, pausedReason: null });
        broadcast('download-resumed', { id });
        executeDownloadForId(id, {
            url: item.url,
            format: item.format,
            outDir: item.downloadDir ? path.dirname(item.downloadDir) : undefined,
            webContents: null,
            quality: item.quality,
            abrKbps: item.abrKbps,
            downloadDir: item.downloadDir,
            requestedTitle: item.title,
            pendingItem: item
        }).catch((err) => console.warn('[DownloadManager] resumed download failed:', err?.message));
        return { ok: true };
    }

    const gids = getAria2cGids(id);
    if (gids.length > 0) {
        let anyResumed = false;
        for (const gid of gids) {
            try {
                await aria2cUnpause(gid);
                anyResumed = true;
            } catch (error) {
                console.warn(`[DownloadManager] aria2 unpause ${gid} failed:`, error.message);
            }
        }
        if (!anyResumed) return { ok: false, message: 'Failed to resume download' };
        const obj = activeDownloads.get(id);
        if (obj) activeDownloads.set(id, { ...obj, paused: false, pausedReason: null });
        broadcast('download-resumed', { id });
        return { ok: true };
    }

    const rec = ytdlpDownloads.get(id);
    if (!rec) return { ok: false, message: 'Download not found or cannot be resumed' };
    const obj = activeDownloads.get(id);
    if (obj) activeDownloads.set(id, { ...obj, paused: false, pausedReason: null });
    broadcast('download-resumed', { id });
    launchYtDlpProcess(rec.state, true);
    return { ok: true };
}

// -------- Helpers --------

function getDownloadDir(outDir, format) {
    const fmt = String(format || 'mp4').toLowerCase();
    const subfolder = fmt === 'mp3'
        ? 'DownTube-Audios'
        : fmt === '3gp'
        ? 'DownTube-3GP'
        : 'DownTube-Videos';
    const dir = path.join(outDir, subfolder);
    try { fs.mkdirSync(dir, { recursive: true }); } catch {}
    return dir;
}

// -------- Execute a registered download --------

async function executeDownloadForId(downloadId, { url, format, outDir, webContents, quality, abrKbps, playlistStart, playlistEnd, downloadDir, requestedTitle, pendingItem }) {
    try {
        const stats = await withConcurrency(async () => {
            if (cancelledBeforeStart.has(downloadId) || cancelledDownloads.has(downloadId)) {
                cancelledBeforeStart.delete(downloadId);
                return { cancelled: true };
            }
            const useAria2c = daemonPort() > 0;
            try {
                return useAria2c
                    ? await startAria2cDownload({ id: downloadId, url, format, outDir, webContents, quality, abrKbps, playlistStart, playlistEnd, downloadDir, requestedTitle })
                    : await downloadWithYtDlp({ id: downloadId, url, format, outDir, webContents, quality, abrKbps, playlistStart, playlistEnd, downloadDir });
            } catch (firstErr) {
                if (firstErr?.cancelled || cancelledDownloads.has(downloadId)) {
                    return { cancelled: true };
                }
                if (!useAria2c) throw firstErr;
                console.log(`[DownloadManager] aria2c failed, retrying with yt-dlp: ${firstErr.message}`);
                activeDownloads.set(downloadId, {
                    id: downloadId, url, format, title: requestedTitle,
                    percent: 0, startedAt: Date.now(), downloadDir, pendingItem
                });
                aria2cGids.delete(downloadId);
                return await downloadWithYtDlp({ id: downloadId, url, format, outDir, webContents, quality, abrKbps, playlistStart, playlistEnd, downloadDir });
            }
        });

        if (stats && stats.cancelled) {
            downloadStore.remove(pendingItem);
            return { ok: true, cancelled: true };
        }
        const completed = stats?.completed || 1;
        const totalItems = stats?.totalItems || completed;
        downloadStore.remove(pendingItem);
        broadcast('download-complete', { ok: true, ...stats, totalItems, completed, outDir });
        return { ok: true, ...stats };
    } catch (err) {
        if (err?.cancelled || cancelledDownloads.has(downloadId)) {
            downloadStore.remove(pendingItem);
            return { ok: true, cancelled: true };
        }
        downloadStore.remove(pendingItem);
        broadcast('download-error', { message: err?.message || String(err) });
        err.__broadcast = true;
        throw err;
    } finally {
        cancelledBeforeStart.delete(downloadId);
        cancelledDownloads.delete(downloadId);
    }
}

// -------- Start Download --------

async function startDownload(args, webContents) {
    try {
        const { url, format, quality, abrKbps, playlistStart, playlistEnd, title: requestedTitle } = args || {};
        await ErrorHandler.validateUrl(url);

        const settings = getSettings();
        const outDir = args.outputDir || settings.defaultOutputDir || getDefaultOutputDir();
        await ErrorHandler.validateOutputDirectory(outDir);
        const downloadDir = getDownloadDir(outDir, format);

        const downloadId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const pendingItem = { url, format, quality, abrKbps, downloadDir, title: requestedTitle };
        activeDownloads.set(downloadId, {
            id: downloadId, url, format, title: requestedTitle,
            percent: 0, startedAt: Date.now(), downloadDir, pendingItem
        });
        downloadStore.add(pendingItem);

        return await executeDownloadForId(downloadId, {
            url, format, outDir, webContents, quality, abrKbps,
            playlistStart, playlistEnd, downloadDir, requestedTitle, pendingItem
        });
    } catch (error) {
        await ErrorHandler.handleError(error, 'start-download');
        if (!error.__broadcast) {
            broadcast('download-error', {
                message: ErrorHandler.getErrorMessage(error),
                errorType: error.type || ErrorHandler.errorTypes.UNKNOWN
            });
        }
        throw error;
    }
}

// -------- Cancel --------

async function cancelDownload(id) {
    try {
        const obj0 = activeDownloads.get(id);
        const gids = getAria2cGids(id);
        const child = downloadProcesses.get(id);
        const rec = ytdlpDownloads.get(id);
        if (!obj0 && gids.length === 0 && !child && !rec) {
            return { ok: false, message: 'Download not found' };
        }

        if (obj0?.pendingItem) downloadStore.remove(obj0.pendingItem);

        const hasRunningJob = gids.length > 0 || !!child || !!rec;
        if (hasRunningJob) cancelledDownloads.add(id);
        if (!obj0?.paused && !child && gids.length === 0 && !rec) {
            cancelledBeforeStart.add(id);
        }

        if (gids.length > 0) {
            const info = aria2cGids.get(id);
            aria2cGids.delete(id);
            for (const gid of gids) {
                try { await aria2cRemove(gid); } catch {}
            }
            cleanupAria2cTempPaths(
                info?.tempPaths,
                obj0?.downloadDir,
                obj0?.path,
                baseNameFromPath(obj0?.path)
            );
            activeDownloads.delete(id);
            broadcast('download-cancelled', { id });
            return { ok: true };
        }

        if (child) {
            terminationReasons.set(id, 'cancelled');
            killProcessTree(child);
            await new Promise((resolve) => setTimeout(resolve, 300));
        } else if (rec) {
            ytdlpDownloads.delete(id);
            rec.resolve({ cancelled: true });
        }

        const obj = activeDownloads.get(id);
        if (obj) {
            cleanupDownloadArtifacts({
                downloadDir: obj.downloadDir,
                destPath: obj.path,
                baseName: baseNameFromPath(obj.path),
                includeFinal: true
            });
        }
        activeDownloads.delete(id);
        if (!hasRunningJob) cancelledDownloads.delete(id);
        broadcast('download-cancelled', { id });
        return { ok: true };
    } catch (e) {
        return { ok: false, message: e?.message || String(e) };
    }
}

// -------- Batch pause / resume --------

const {
    pauseAllDownloads,
    resumeAllDownloads,
    resumeAutoPaused,
    resumePendingDownloads
} = createBatchOperations({ pauseDownload, resumeDownload, executeDownloadForId });

module.exports = {
    startDownload,
    cancelDownload,
    pauseDownload,
    resumeDownload,
    getActiveDownloads,
    pauseAllDownloads,
    resumeAllDownloads,
    resumeAutoPaused,
    resumePendingDownloads
};
