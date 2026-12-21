const { app } = require('electron');
const { broadcast } = require('../utils/broadcast');

const PROTOCOL = 'downtube';
let pendingLinks = [];

function parseDeepLink(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return null;
    if (!rawUrl.startsWith(`${PROTOCOL}://`)) return null;
    try {
        const url = new URL(rawUrl);
        if (url.protocol !== `${PROTOCOL}:`) return null;
        const target = url.searchParams.get('url');
        if (!target) return null;
        let targetUrl;
        try {
            targetUrl = new URL(target);
        } catch {
            return null;
        }
        if (!/^https?:$/.test(targetUrl.protocol)) return null;
        if (!/(^|\.)(youtube\.com|youtu\.be)$/i.test(targetUrl.hostname)) return null;
        const rawFormat = url.searchParams.get('format');
        const format = rawFormat === 'mp3' ? 'mp3' : rawFormat === '3gp' ? '3gp' : 'mp4';
        const autoStart = url.searchParams.get('autoStart') === 'true';
        return { url: target, format, autoStart };
    } catch {
        return null;
    }
}

function handleDeepLink(rawUrl) {
    const payload = parseDeepLink(rawUrl);
    if (!payload) return false;
    pendingLinks.push(payload);
    broadcast('deep-link', payload);
    return true;
}

function extractDeepLinkFromArgv(argv) {
    if (!Array.isArray(argv)) return null;
    return argv.find((arg) => typeof arg === 'string' && arg.startsWith(`${PROTOCOL}://`)) || null;
}

function registerProtocolClient() {
    if (app.isPackaged) {
        app.setAsDefaultProtocolClient(PROTOCOL);
    } else {
        const exe = process.execPath;
        const entry = process.argv[1];
        if (exe && entry) {
            app.setAsDefaultProtocolClient(PROTOCOL, exe, [entry]);
        }
    }
}

function flushPendingLinks() {
    if (!pendingLinks.length) return;
    for (const payload of pendingLinks) {
        broadcast('deep-link', payload);
    }
    pendingLinks = [];
}

module.exports = {
    PROTOCOL,
    handleDeepLink,
    extractDeepLinkFromArgv,
    registerProtocolClient,
    flushPendingLinks
};
