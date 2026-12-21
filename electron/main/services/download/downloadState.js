/**
 * Shared in-memory state for the download pipeline.
 */
const activeDownloads = new Map();
const downloadProcesses = new Map();
const terminationReasons = new Map();
const aria2cGids = new Map(); // downloadId -> { gids: string[], isRpc: true, tempPaths?: string[] }
const ytdlpDownloads = new Map(); // downloadId -> { state, resolve }
const cancelledBeforeStart = new Set(); // ids queued but cancelled before they began
const cancelledDownloads = new Set(); // ids cancelled while starting/running

/** Return the array of aria2c gids for a download (video + optional audio). */
function getAria2cGids(id) {
    const info = aria2cGids.get(id);
    if (!info) return [];
    if (Array.isArray(info.gids)) return info.gids;
    return info.gid ? [info.gid] : [];
}

module.exports = {
    activeDownloads,
    downloadProcesses,
    terminationReasons,
    aria2cGids,
    ytdlpDownloads,
    cancelledBeforeStart,
    cancelledDownloads,
    getAria2cGids
};
