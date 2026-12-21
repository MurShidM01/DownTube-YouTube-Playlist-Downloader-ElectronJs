const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');

const COOKIES_BROWSERS = ['chrome', 'edge', 'firefox', 'brave', 'opera', 'chromium', 'vivaldi'];

let appSettings = {
    theme: 'light',
    font: 'Ubuntu',
    showCompleteDialog: true,
    openFolderOnComplete: false,
    cookiesPath: '',
    cookiesFromBrowser: '',
    proxy: {
        enabled: false,
        scheme: 'http',     // 'http' | 'https' | 'socks5'
        host: '',
        port: '',
        auth: false,
        username: '',
        password: ''
    }
};

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

async function loadSettings() {
    try {
        const file = settingsFile();
        if (fs.existsSync(file)) {
            const data = fs.readFileSync(file, 'utf-8');
            appSettings = { ...appSettings, ...(JSON.parse(data || '{}')) };
        }
    } catch (error) {
        console.error('loadSettings error:', error);
        console.log('Using default settings due to corruption');
    }
}

function saveSettings() {
    try {
        const file = settingsFile();
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const tempFile = `${file}.tmp`;
        fs.writeFileSync(tempFile, JSON.stringify(appSettings, null, 2));
        fs.renameSync(tempFile, file);
    } catch {
        // ignore
    }
}

function getSettings() {
    return appSettings;
}

function updateSettings(next) {
    const prevProxyJson = JSON.stringify(appSettings?.proxy || {});
    const incoming = { ...(next || {}) };
    // Deep-merge the nested `proxy` object so a partial proxy update doesn't
    // wipe siblings (the top-level merge is intentionally shallow everywhere
    // else, matching existing behavior).
    if (incoming.proxy && typeof incoming.proxy === 'object') {
        incoming.proxy = { ...(appSettings.proxy || {}), ...incoming.proxy };
    }
    appSettings = { ...appSettings, ...incoming };
    saveSettings();
    // If the proxy config changed, drop the cached undici/agent dispatcher so
    // the next request rebuilds it against the new URL. Lazy-required to avoid
    // a circular dependency (proxyService requires getSettings from here).
    const nextProxyJson = JSON.stringify(appSettings.proxy || {});
    if (nextProxyJson !== prevProxyJson) {
        try { require('./proxyService').clearCache(); } catch {}
    }
    return appSettings;
}

function getDefaultOutputDir() {
    const outDir = path.join(os.homedir(), 'Downloads', 'DownTube');
    try {
        fs.mkdirSync(outDir, { recursive: true });
    } catch {}
    return outDir;
}

function getCookiesArgs() {
    try {
        const args = [];

        // Explicit cookies file (JSON is converted to Netscape format).
        const cookiesPath = appSettings?.cookiesPath;
        if (cookiesPath && typeof cookiesPath === 'string' && fs.existsSync(cookiesPath)) {
            // Lazy-required to avoid a circular dependency (cookiesService is
            // self-contained and does not require this module).
            const { ensureNetscapeCookies } = require('./cookiesService');
            const readyPath = ensureNetscapeCookies(cookiesPath);
            if (readyPath && fs.existsSync(readyPath)) {
                args.push('--cookies', readyPath);
            }
        }

        // Cookies read directly from an installed browser (yt-dlp handles the
        // extraction). Lets users sign in to YouTube in their browser instead
        // of exporting a cookies file manually.
        const browser = String(appSettings?.cookiesFromBrowser || '').toLowerCase();
        if (browser && COOKIES_BROWSERS.includes(browser)) {
            args.push('--cookies-from-browser', browser);
        }

        return args;
    } catch {
        return [];
    }
}

module.exports = {
    loadSettings,
    getSettings,
    updateSettings,
    getDefaultOutputDir,
    getCookiesArgs,
    settingsFile,
    COOKIES_BROWSERS
};
