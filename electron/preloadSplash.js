const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, listener) {
    const handler = (_event, payload) => listener(payload);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('splashAPI', {
    retryConnection: () => ipcRenderer.send('retry-connection'),
    quitApp: () => ipcRenderer.send('quit-app'),
    minimizeWindow: () => ipcRenderer.send('splash-minimize'),
    onNoInternet: (cb) => subscribe('no-internet', cb),
    onOfflineBlock: (cb) => subscribe('offline-block', cb),
    onApplyFont: (cb) => subscribe('apply-font', cb),
    onDependencyProgress: (cb) => subscribe('dependency-download-progress', cb),
    onDependencyComplete: (cb) => subscribe('dependency-download-complete', cb),
    onSplashStatus: (cb) => subscribe('splash-status', cb),
    onDepsPath: (cb) => subscribe('deps-path', cb)
});
