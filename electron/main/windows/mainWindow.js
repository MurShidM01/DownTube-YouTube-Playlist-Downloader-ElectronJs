const { BrowserWindow, app } = require('electron');
const path = require('path');
const { setMainWindow, getMainWindow } = require('../state');
const { getAppIconPath } = require('../utils/appPaths');

function isAllowedAppUrl(url, devServerUrl) {
    if (devServerUrl && url.startsWith(devServerUrl)) return true;
    return url.startsWith('file://');
}

function buildWindow(show = false) {
    const { screen, shell } = require('electron');
    const { width: workWidth, height: workHeight } = screen.getPrimaryDisplay().workAreaSize;
    const targetWidth = Math.round(workWidth * 0.9);
    const targetHeight = Math.round(workHeight * 0.9);

    const win = new BrowserWindow({
        width: targetWidth,
        height: targetHeight,
        minWidth: 980,
        minHeight: 640,
        backgroundColor: '#00000000',
        title: 'DownTube - YouTube Downloader',
        frame: false,
        titleBarStyle: 'hidden',
        transparent: true,
        roundedCorners: true,
        icon: getAppIconPath(),
        webPreferences: {
            contextIsolation: true,
            preload: path.join(__dirname, '..', '..', 'preload.js'),
            sandbox: false,
            nodeIntegration: false
        },
        show
    });

    win.__isDownTubeWindow = true;
    win.removeMenu();
    win.center();

    const devServerUrl = process.env.VITE_DEV_SERVER_URL;
    if (devServerUrl) {
        win.loadURL(devServerUrl);
    } else {
        win.loadFile(path.join(app.getAppPath(), 'dist', 'renderer', 'index.html'));
    }

    win.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:\/\//i.test(url)) {
            shell.openExternal(url).catch((err) => {
                console.error('[shell.openExternal] Failed to open URL:', url, err?.message || err);
            });
        }
        return { action: 'deny' };
    });

    win.webContents.on('will-navigate', (event, url) => {
        if (isAllowedAppUrl(url, devServerUrl)) return;
        event.preventDefault();
        if (/^https?:\/\//i.test(url)) {
            shell.openExternal(url).catch(() => {});
        }
    });

    return win;
}

function promoteFallbackMainWindow(closedWindow) {
    if (getMainWindow() !== closedWindow) return;
    const fallback = BrowserWindow.getAllWindows().find(
        (w) => w !== closedWindow && !w.isDestroyed() && w.__isDownTubeWindow
    );
    setMainWindow(fallback || null);
}

function createMainWindow(show = false) {
    const mainWindow = buildWindow(show);
    setMainWindow(mainWindow);
    mainWindow.on('closed', () => {
        promoteFallbackMainWindow(mainWindow);
    });
    return mainWindow;
}

/**
 * Open an additional application window without replacing the primary
 * "main window" reference. Used when the user launches the app a second time
 * while one instance is already running.
 */
function createAdditionalWindow() {
    const win = buildWindow(true);
    win.on('closed', () => {
        promoteFallbackMainWindow(win);
    });
    return win;
}

module.exports = { createMainWindow, createAdditionalWindow };
