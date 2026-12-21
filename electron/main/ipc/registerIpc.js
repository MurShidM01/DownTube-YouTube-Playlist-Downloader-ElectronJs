const { ipcMain, dialog, shell, BrowserWindow, app } = require('electron');
const fs = require('fs');
const path = require('path');
const ErrorHandler = require('../services/errorHandler');
const UpdateChecker = require('../services/updateChecker');
const { getMainWindow, getSplashWindow, getAppMode, setAppMode } = require('../state');
const { getDefaultOutputDir, getSettings, updateSettings } = require('../services/settingsService');
const { getHistory, clearHistory } = require('../services/historyService');
const { handleProbeFormats, handleFetchInfo } = require('../services/ytdlpService');
const {
    startDownload,
    cancelDownload,
    pauseDownload,
    resumeDownload,
    getActiveDownloads,
    pauseAllDownloads,
    resumeAllDownloads
} = require('../services/download/downloadManager');
const { isOnline } = require('../services/networkMonitor');
const { startConversion, getActiveConversions } = require('../services/conversion/videoToAudioService');
const {
    checkDependencies,
    downloadMissingDependencies,
    getDependencyPaths,
    getDependencyManager
} = require('../services/dependencyService');
const { initializeDependencies } = require('../services/dependencyInitService');
const { testProxy } = require('../services/proxyService');
const { startDaemon, stopDaemon } = require('../services/aria2cService');
const { buildAppMode } = require('../utils/appMode');
const { broadcast } = require('../utils/broadcast');

function dialogOwner(event) {
    const senderWindow = event?.sender ? BrowserWindow.fromWebContents(event.sender) : null;
    if (senderWindow && !senderWindow.isDestroyed()) return senderWindow;
    const main = getMainWindow();
    return main && !main.isDestroyed() ? main : null;
}

function showOpenDialog(event, options) {
    const owner = dialogOwner(event);
    return owner ? dialog.showOpenDialog(owner, options) : dialog.showOpenDialog(options);
}

async function restartDaemonIfAvailable() {
    const dm = getDependencyManager();
    if (!dm) return;
    try {
        await stopDaemon();
        await startDaemon(dm.getBinPath());
    } catch (error) {
        console.warn('[Startup] aria2c daemon restart skipped:', error.message);
    }
}

function sendOfflineBlock() {
    const payload = {
        title: 'Offline mode',
        message: 'You are offline and FFmpeg is not available. Connect to the internet to download FFmpeg.'
    };
    const splashWindow = getSplashWindow();
    if (splashWindow && !splashWindow.isDestroyed()) {
        splashWindow.webContents.send('offline-block', payload);
    } else {
        broadcast('offline-block', payload);
    }
}

function registerIpc() {
    ipcMain.handle('get-default-output-dir', async () => getDefaultOutputDir());
    ipcMain.handle('get-active-downloads', async () => getActiveDownloads());
    ipcMain.handle('get-active-conversions', async () => getActiveConversions());
    ipcMain.handle('get-history', async () => getHistory());

    ipcMain.handle('clear-history', async () => {
        clearHistory();
        return { ok: true };
    });

    ipcMain.handle('show-item-in-folder', async (_event, filePath) => {
        try {
            if (!filePath || !fs.existsSync(filePath)) {
                return { ok: false, error: 'File not found' };
            }
            shell.showItemInFolder(filePath);
            return { ok: true };
        } catch (error) {
            console.error('Error showing item in folder:', error);
            return { ok: false, error: error.message };
        }
    });

    ipcMain.handle('open-path', async (_event, folderPath) => {
        try {
            const errorMessage = await shell.openPath(folderPath);
            if (errorMessage) return { ok: false, error: errorMessage };
            return { ok: true };
        } catch (error) {
            console.error('Error opening path:', error);
            return { ok: false, error: error.message };
        }
    });

    ipcMain.handle('get-settings', async () => getSettings());
    ipcMain.handle('get-app-mode', async () => getAppMode());

    ipcMain.handle('save-settings', async (_event, next) => {
        const prevProxyJson = JSON.stringify(getSettings()?.proxy || {});
        const updated = updateSettings(next);
        const nextProxyJson = JSON.stringify(updated?.proxy || {});
        if (nextProxyJson !== prevProxyJson) {
            restartDaemonIfAvailable();
        }
        return updated;
    });

    ipcMain.handle('get-app-info', async () => {
        let author = '';
        let description = '';
        try {
            const pkgPath = path.join(app.getAppPath(), 'package.json');
            const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
            author = typeof pkg.author === 'string' ? pkg.author : (pkg.author?.name || '');
            description = pkg.description || '';
        } catch {}
        return {
            name: app.getName(),
            version: app.getVersion(),
            author,
            description
        };
    });

    ipcMain.handle('window-close', async (event) => {
        try {
            const win = BrowserWindow.fromWebContents(event.sender);
            if (win) win.close();
            return { ok: true };
        } catch (e) {
            return { ok: false, message: e?.message || String(e) };
        }
    });

    ipcMain.handle('window-minimize', async (event) => {
        try {
            const win = BrowserWindow.fromWebContents(event.sender);
            if (win) win.minimize();
            return { ok: true };
        } catch (e) {
            return { ok: false, message: e?.message || String(e) };
        }
    });

    ipcMain.handle('window-maximize-toggle', async (event) => {
        try {
            const win = BrowserWindow.fromWebContents(event.sender);
            if (!win) return { ok: false };
            if (win.isMaximized()) win.unmaximize(); else win.maximize();
            return { ok: true };
        } catch (e) {
            return { ok: false, message: e?.message || String(e) };
        }
    });

    ipcMain.handle('probe-formats', async (_event, url) => handleProbeFormats(url));
    ipcMain.handle('fetch-info', async (_event, url) => handleFetchInfo(url));
    ipcMain.handle('start-download', async (event, args) => startDownload(args, event.sender));
    ipcMain.handle('start-conversion', async (_event, args) => startConversion(args));
    ipcMain.handle('cancel-download', async (_event, id) => cancelDownload(id));
    ipcMain.handle('pause-download', async (_event, id) => pauseDownload(id));
    ipcMain.handle('resume-download', async (_event, id) => resumeDownload(id));
    ipcMain.handle('pause-all-downloads', async () => pauseAllDownloads('user'));
    ipcMain.handle('resume-all-downloads', async () => resumeAllDownloads());
    ipcMain.handle('get-network-status', async () => ({ online: isOnline() }));

    ipcMain.handle('check-for-updates', async (_event, options = {}) => {
        try {
            const updateInfo = await UpdateChecker.checkForUpdates({ force: !!options?.force });
            if (updateInfo) {
                return { ok: true, hasUpdate: true, updateInfo };
            }
            return { ok: true, hasUpdate: false };
        } catch (error) {
            await ErrorHandler.handleError(error, 'check-for-updates');
            return { ok: false, message: ErrorHandler.getErrorMessage(error) };
        }
    });

    ipcMain.handle('test-proxy', async (_event, cfg) => {
        try {
            return await testProxy(cfg);
        } catch (error) {
            await ErrorHandler.handleError(error, 'test-proxy');
            return { ok: false, message: ErrorHandler.getErrorMessage(error) };
        }
    });

    ipcMain.handle('show-update-dialog', async (_event, updateInfo) => {
        try {
            await UpdateChecker.showUpdateDialog(updateInfo);
            return { ok: true };
        } catch (error) {
            await ErrorHandler.handleError(error, 'show-update-dialog');
            return { ok: false, message: ErrorHandler.getErrorMessage(error) };
        }
    });

    ipcMain.handle('get-update-preferences', async () => {
        try {
            const data = UpdateChecker.readPreferences();
            return {
                ok: true,
                preferences: {
                    lastCheck: data.lastCheck || 0,
                    skippedVersions: data.skippedVersions || [],
                    dontShowAgain: data.dontShowAgain || []
                }
            };
        } catch (error) {
            await ErrorHandler.handleError(error, 'get-update-preferences');
            return { ok: false, message: ErrorHandler.getErrorMessage(error) };
        }
    });

    ipcMain.handle('choose-output-dir', async (event) => {
        const { canceled, filePaths } = await showOpenDialog(event, {
            properties: ['openDirectory', 'createDirectory']
        });
        if (canceled || !filePaths?.length) return null;
        return filePaths[0];
    });

    ipcMain.handle('choose-cookies-file', async (event) => {
        const { canceled, filePaths } = await showOpenDialog(event, {
            properties: ['openFile'],
            filters: [
                { name: 'Cookies', extensions: ['txt', 'cookies', 'json'] },
                { name: 'All Files', extensions: ['*'] }
            ]
        });
        if (canceled || !filePaths?.length) return null;
        return filePaths[0];
    });

    ipcMain.handle('choose-video-files', async (event) => {
        const { canceled, filePaths } = await showOpenDialog(event, {
            properties: ['openFile', 'multiSelections'],
            filters: [
                { name: 'Video Files', extensions: ['mp4', 'mkv', 'avi', 'mov', 'webm', 'flv', 'm4v', 'mpeg', 'mpg'] },
                { name: 'All Files', extensions: ['*'] }
            ]
        });
        if (canceled || !filePaths?.length) return [];
        return filePaths;
    });

    ipcMain.handle('check-dependencies', async () => {
        try {
            const status = checkDependencies();
            if (!status) return { ok: false, message: 'Dependency manager not initialized' };
            return { ok: true, ...status };
        } catch (error) {
            await ErrorHandler.handleError(error, 'check-dependencies');
            return { ok: false, message: ErrorHandler.getErrorMessage(error) };
        }
    });

    ipcMain.handle('download-dependencies', async () => {
        try {
            const progressCallback = (progress) => broadcast('dependency-download-progress', progress);
            const result = await downloadMissingDependencies(progressCallback);
            broadcast('dependency-download-complete', { success: true });
            return { ok: true, ...result };
        } catch (error) {
            await ErrorHandler.handleError(error, 'download-dependencies');
            broadcast('dependency-download-complete', { success: false, error: error.message });
            return { ok: false, message: ErrorHandler.getErrorMessage(error) };
        }
    });

    ipcMain.handle('get-dependency-paths', async () => {
        try {
            const paths = getDependencyPaths();
            if (!paths) return { ok: false, message: 'Dependency manager not initialized' };
            return { ok: true, ...paths };
        } catch (error) {
            await ErrorHandler.handleError(error, 'get-dependency-paths');
            return { ok: false, message: ErrorHandler.getErrorMessage(error) };
        }
    });

    ipcMain.on('quit-app', () => app.quit());

    ipcMain.on('splash-minimize', (event) => {
        const splash = getSplashWindow();
        if (!splash || splash.isDestroyed()) return;
        if (event.sender !== splash.webContents) return;
        splash.minimize();
    });

    ipcMain.on('retry-connection', async () => {
        try {
            console.log('[Startup] Retrying connection...');
            const depStatus = await initializeDependencies();
            const mode = buildAppMode(depStatus);
            setAppMode(mode);
            broadcast('app-mode', mode);

            if (mode.offline && !mode.ffmpegAvailable) {
                sendOfflineBlock();
                return;
            }

            await restartDaemonIfAvailable();
            setTimeout(() => {
                try {
                    const splash = getSplashWindow();
                    if (splash && !splash.isDestroyed()) splash.close();
                } catch {}
                const win = getMainWindow();
                if (win && !win.isDestroyed()) win.show();
            }, 1500);
        } catch (error) {
            console.error('[Startup] retry-connection failed:', error);
        }
    });
}

module.exports = { registerIpc };
