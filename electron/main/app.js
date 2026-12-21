const { app, BrowserWindow } = require('electron');
const path = require('path');
const { loadHistory } = require('./services/historyService');
const { loadSettings } = require('./services/settingsService');
const { initDependencyManager, getDependencyManager } = require('./services/dependencyService');
const { startDaemon, stopDaemon } = require('./services/aria2cService');
const { createMainWindow, createAdditionalWindow } = require('./windows/mainWindow');
const { createSplash } = require('./windows/splashWindow');
const { initializeDependencies } = require('./services/dependencyInitService');
const UpdateChecker = require('./services/updateChecker');
const { registerIpc } = require('./ipc/registerIpc');
const { startMonitoring, stopMonitoring } = require('./services/networkMonitor');
const downloadManager = require('./services/download/downloadManager');
const { getMainWindow, getSplashWindow, setAppMode } = require('./state');
const { broadcast } = require('./utils/broadcast');
const { buildAppMode } = require('./utils/appMode');
const {
    handleDeepLink,
    extractDeepLinkFromArgv,
    registerProtocolClient,
    flushPendingLinks
} = require('./services/deepLinkService');

// Set the data directory before taking the single-instance lock so both use
// the same location. Packaged builds use "DownTube"; dev uses "DownTube-Dev".
const userDataDir = path.join(app.getPath('appData'), app.isPackaged ? 'DownTube' : 'DownTube-Dev');
app.setPath('userData', userDataDir);

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
    app.quit();
}

// Transparent windows on Windows require the GPU compositor to blend the
// rounded corners with the desktop.
app.commandLine.appendSwitch('disable-features', 'MojoIpcz');

function sendOfflineBlock() {
    const splashWindow = getSplashWindow();
    if (splashWindow && !splashWindow.isDestroyed()) {
        splashWindow.webContents.send('offline-block', {
            title: 'Offline mode',
            message: 'You are offline and FFmpeg is not available. Connect to the internet to download FFmpeg.'
        });
    }
}

async function startApp() {
    await loadHistory();
    await loadSettings();

    initDependencyManager();

    const dm = getDependencyManager();
    if (dm) {
        startDaemon(dm.getBinPath()).catch((err) =>
            console.warn('[Startup] aria2c RPC daemon unavailable:', err.message)
        );
    }

    console.log('[Startup] Current working directory:', process.cwd());
    console.log('[Startup] App resources path:', process.resourcesPath);
    console.log('[Startup] App path:', app.getAppPath());

    createSplash();
    createMainWindow(false);

    registerIpc();
    startMonitoring(downloadManager);

    const depStatus = await initializeDependencies();
    const mode = buildAppMode(depStatus);

    setAppMode(mode);
    broadcast('app-mode', mode);

    if (mode.offline && !mode.ffmpegAvailable) {
        sendOfflineBlock();
        return;
    }

    downloadManager.resumePendingDownloads()
        .then((r) => {
            if (r?.restored) console.log(`[Startup] Restored ${r.restored} paused download(s)`);
        })
        .catch((err) => console.warn('[Startup] resumePendingDownloads error:', err?.message));

    if (!mode.offline) {
        setTimeout(async () => {
            try {
                const updateInfo = await UpdateChecker.checkForUpdates();
                if (updateInfo && await UpdateChecker.shouldShowUpdate(updateInfo)) {
                    broadcast('update-available', updateInfo);
                    setTimeout(async () => {
                        await UpdateChecker.showUpdateDialog(updateInfo);
                    }, 3000);
                }
            } catch (error) {
                console.error('Error during update check:', error);
            }
        }, 5000);
    }

    const revealMainWindow = () => {
        const win = getMainWindow();
        const splash = getSplashWindow();
        if (!win) return;

        const show = () => {
            try {
                if (splash && !splash.isDestroyed()) splash.close();
            } catch {}
            if (!win.isDestroyed() && !win.isVisible()) {
                win.show();
            }
        };

        if (win.webContents.isLoadingMainFrame()) {
            win.webContents.once('did-finish-load', show);
        } else {
            show();
        }
        setTimeout(show, 2000);
    };

    const splashDelay = !depStatus.allAvailable ? 2500 : 1800;
    setTimeout(revealMainWindow, splashDelay);
}

if (gotSingleInstanceLock) {
    app.on('second-instance', (_event, argv) => {
        const link = extractDeepLinkFromArgv(argv);
        const win = createAdditionalWindow();
        if (link) handleDeepLink(link);
        if (win) {
            if (win.isMinimized()) win.restore();
            win.show();
            win.focus();
        }
    });

    app.on('open-url', (event, url) => {
        event.preventDefault();
        handleDeepLink(url);
    });

    app.whenReady().then(async () => {
        registerProtocolClient();

        const initialLink = extractDeepLinkFromArgv(process.argv);
        if (initialLink) handleDeepLink(initialLink);

        await startApp();
        flushPendingLinks();

        app.on('activate', () => {
            if (BrowserWindow.getAllWindows().length === 0) {
                createSplash();
                createMainWindow(false);
                setTimeout(() => {
                    try {
                        const splash = getSplashWindow();
                        if (splash && !splash.isDestroyed()) splash.close();
                    } catch {}
                    const win = getMainWindow();
                    if (win && !win.isDestroyed()) win.show();
                }, 2200);
            }
        });
    });
}

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
    stopDaemon().catch(() => {});
    stopMonitoring();
});

module.exports = { startApp };
