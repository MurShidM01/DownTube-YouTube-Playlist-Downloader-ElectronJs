const { BrowserWindow } = require('electron');
const path = require('path');
const { setSplashWindow } = require('../state');
const { getSettings } = require('../services/settingsService');
const { getAppIconPath } = require('../utils/appPaths');

function createSplash() {
    const iconPath = getAppIconPath();
    const splashWindow = new BrowserWindow({
        width: 550,
        height: 500,
        frame: false,
        transparent: true,
        resizable: false,
        alwaysOnTop: true,
        backgroundColor: '#00000000',
        icon: iconPath,
        webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            preload: path.join(__dirname, '..', '..', 'preloadSplash.js'),
            sandbox: false
        }
    });

    splashWindow.loadFile(path.join(__dirname, '..', '..', 'renderer', 'splash.html'));

    splashWindow.webContents.once('did-finish-load', () => {
        const settings = getSettings();
        if (settings && settings.font) {
            splashWindow.webContents.send('apply-font', settings.font);
        }
    });

    setSplashWindow(splashWindow);
    return splashWindow;
}

module.exports = { createSplash };
