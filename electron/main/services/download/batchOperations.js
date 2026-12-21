const downloadStore = require('./downloadStore');
const { broadcast } = require('../../utils/broadcast');
const { activeDownloads } = require('./downloadState');

/**
 * Batch pause/resume helpers. Built with callbacks so they can reuse the
 * single-item pause/resume/execute logic without circular imports.
 */
function createBatchOperations({ pauseDownload, resumeDownload, executeDownloadForId }) {
    async function pauseAllDownloads(reason = 'user') {
        const paused = [];
        for (const [id, obj] of Array.from(activeDownloads.entries())) {
            if (!obj || obj.paused) continue;
            try {
                const res = await pauseDownload(id, reason);
                if (res?.ok) paused.push(id);
            } catch (e) {
                console.warn(`[DownloadManager] Failed to pause ${id}:`, e.message);
            }
        }
        return paused;
    }

    async function resumeAllDownloads() {
        const resumed = [];
        for (const [id, obj] of Array.from(activeDownloads.entries())) {
            if (!obj || !obj.paused) continue;
            try {
                const res = await resumeDownload(id);
                if (res?.ok) resumed.push(id);
            } catch (e) {
                console.warn(`[DownloadManager] Failed to resume ${id}:`, e.message);
            }
        }
        return resumed;
    }

    async function resumeAutoPaused() {
        const resumed = [];
        for (const [id, obj] of Array.from(activeDownloads.entries())) {
            if (!obj || !obj.paused) continue;
            if (obj.pausedReason !== 'network') continue;
            try {
                const res = await resumeDownload(id);
                if (res?.ok) resumed.push(id);
            } catch (e) {
                console.warn(`[DownloadManager] Failed to resume ${id}:`, e.message);
            }
        }
        return resumed;
    }

    async function resumePendingDownloads() {
        const pending = downloadStore.getAll();
        if (!pending.length) return { ok: true, restored: 0 };
        console.log(`[DownloadManager] Restoring ${pending.length} paused download(s) from last session...`);

        let restored = 0;
        for (const item of pending) {
            try {
                const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
                activeDownloads.set(id, {
                    id,
                    url: item.url,
                    format: item.format,
                    title: item.title || '',
                    percent: 0,
                    startedAt: Date.now(),
                    downloadDir: item.downloadDir,
                    pendingItem: item,
                    paused: true,
                    pausedReason: 'restored'
                });
                broadcast('download-paused', {
                    id,
                    reason: 'restored',
                    paused: true,
                    title: item.title || '',
                    format: item.format,
                    url: item.url
                });
                restored++;
            } catch (e) {
                console.warn(`[DownloadManager] Failed to restore ${item.url}: ${e.message}`);
                downloadStore.remove(item);
            }
        }
        return { ok: true, restored };
    }

    return {
        pauseAllDownloads,
        resumeAllDownloads,
        resumeAutoPaused,
        resumePendingDownloads
    };
}

module.exports = { createBatchOperations };
