const {
    ARIA2_TAG,
    getAria2cPath,
    ensureAria2c,
    downloadWithAria2c
} = require('./aria2c/aria2cBinary');
const {
    startDaemon,
    stopDaemon,
    daemonPort,
    addDownload,
    pauseDownload,
    unpauseDownload,
    removeDownload,
    getStatus
} = require('./aria2c/aria2cRpc');
const { resolveMediaUrl } = require('./aria2c/aria2cMedia');

module.exports = {
    // Bootstrap
    getAria2cPath,
    ensureAria2c,
    downloadWithAria2c,
    ARIA2_TAG,
    // RPC Daemon
    startDaemon,
    stopDaemon,
    daemonPort,
    // Download management via RPC
    addDownload,
    pauseDownload,
    unpauseDownload,
    removeDownload,
    getStatus,
    // URL resolution
    resolveMediaUrl
};
