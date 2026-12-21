/**
 * proxyService — central source of truth for proxy configuration.
 *
 * Users configure a proxy in Settings (HTTP / HTTPS / SOCKS5, with or without
 * auth). This module turns the saved settings into the shapes the rest of the
 * app needs, so every network path honors the same config:
 *
 *   - getProxyAgent()   → an Agent for native https.request's `agent` option
 *                         (covers the 4 in-app HTTPS sites: internet check,
 *                         update check, dependency download). null = go direct.
 *   - getProxyUrl()     → "scheme://[user:pass@]host:port" string.
 *   - getProxyArgs()    → ['--proxy', url] or [] for yt-dlp CLI args and
 *                         aria2c --all-proxy arg.
 *   - getProxyEnv()     → { HTTP_PROXY, HTTPS_PROXY, ALL_PROXY, ... } for
 *                         spawned children (ffmpeg-merge etc.).
 *   - testProxy(cfg)    → probe used by the Settings "Test Proxy" button.
 *
 * Backends:
 *   - http/https proxy → https-proxy-agent's HttpsProxyAgent (CONNECT tunnel).
 *   - socks5 proxy     → socks-proxy-agent's SocksProxyAgent.
 * Both produce a standard https.Agent, so the call sites stay on
 * https.request and only add an `agent:` option — minimal, no streaming
 * rewrite. (A future aria2c download engine will read getProxyUrl() directly.)
 */

const https = require('https');
const { getSettings } = require('./settingsService');

const SUPPORTED_SCHEMES = ['http', 'https', 'socks5'];

// Cache one Agent per proxy URL so we don't rebuild/leak socket pools.
let cachedUrl = null;
let cachedAgent = null;

function normalizeConfig(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.enabled !== true) return null;

    const scheme = String(raw.scheme || 'http').toLowerCase();
    const host = String(raw.host || '').trim();
    const port = String(raw.port || '').trim();
    const auth = raw.auth === true;
    const username = auth ? String(raw.username || '') : '';
    const password = auth ? String(raw.password || '') : '';

    if (!SUPPORTED_SCHEMES.includes(scheme)) return null;
    if (!host) return null;
    const portNum = Number(port);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) return null;

    return { scheme, host, port: portNum, auth, username, password };
}

/** Read & normalize the saved proxy. null when disabled/invalid. */
function getProxyConfig() {
    try {
        return normalizeConfig(getSettings()?.proxy);
    } catch {
        return null;
    }
}

/**
 * Full proxy URL string: "http://proxy.example.com:8080" or
 * "socks5://user:pass@host:1080". '' when disabled/invalid.
 */
function getProxyUrl() {
    const cfg = getProxyConfig();
    if (!cfg) return '';

    let auth = '';
    if (cfg.auth && cfg.username) {
        const user = encodeURIComponent(cfg.username);
        const pass = cfg.password ? `:${encodeURIComponent(cfg.password)}` : '';
        auth = `${user}${pass}@`;
    }
    return `${cfg.scheme}://${auth}${cfg.host}:${cfg.port}`;
}

/**
 * Build (and cache) an https.Agent for the configured proxy, or null to go
 * direct. The returned agent is what callers pass as `agent:` to https.request.
 */
function getProxyAgent() {
    const url = getProxyUrl();
    if (!url) return null;

    if (url === cachedUrl && cachedAgent) return cachedAgent;

    let agent = null;
    const scheme = getProxyConfig()?.scheme;
    try {
        let AgentCtor;
        if (scheme === 'socks5') {
            ({ SocksProxyAgent: AgentCtor } = require('socks-proxy-agent'));
        } else {
            ({ HttpsProxyAgent: AgentCtor } = require('https-proxy-agent'));
        }
        if (typeof AgentCtor !== 'function') {
            console.error(`[proxyService] No agent constructor available for scheme "${scheme}".`);
            return null;
        }
        agent = new AgentCtor(url);
    } catch (error) {
        console.error('[proxyService] Failed to create proxy agent:', error.message);
        return null;
    }

    cachedUrl = url;
    cachedAgent = agent;
    return agent;
}

/** yt-dlp CLI args for the proxy, mirroring getCookiesArgs()'s shape. */
function getProxyArgs() {
    const url = getProxyUrl();
    return url ? ['--proxy', url] : [];
}

/**
 * Env map for spawned children so sub-tools also honor (or bypass) the proxy.
 *
 * When the app proxy is ON: set HTTP_PROXY/HTTPS_PROXY/ALL_PROXY to the
 * configured URL (overrides any Windows system proxy yt-dlp might pick up).
 * When OFF: set NO_PROXY=* so yt-dlp ignores the Windows system proxy
 * (HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings) and
 * connects directly.
 */
function getProxyEnv() {
    const url = getProxyUrl();
    if (url) {
        return {
            HTTP_PROXY: url,
            HTTPS_PROXY: url,
            ALL_PROXY: url,
            http_proxy: url,
            https_proxy: url,
            all_proxy: url
        };
    }
    // Override any system-proxy discovery (Python's urllib, yt-dlp, etc.)
    // so connections go direct — the app manages proxy via --proxy when on.
    return {
        NO_PROXY: '*',
        no_proxy: '*'
    };
}

/**
 * Probe the proxy by issuing a HEAD request through it. Accepts a config (raw
 * or normalized) so it can test *unsaved* draft values just typed by the user.
 * Resolves { ok: true, latencyMs } on success, { ok: false, message } on any
 * failure — never throws.
 */
async function testProxy(rawCfg) {
    const cfg = normalizeConfig(rawCfg) || getProxyConfig();
    if (!cfg) {
        return { ok: false, message: 'Provide a host and a valid port (1–65535).' };
    }

    let auth = '';
    if (cfg.auth && cfg.username) {
        const user = encodeURIComponent(cfg.username);
        const pass = cfg.password ? `:${encodeURIComponent(cfg.password)}` : '';
        auth = `${user}${pass}@`;
    }
    const constructedUrl = `${cfg.scheme}://${auth}${cfg.host}:${cfg.port}`;

    let agent;
    try {
        let AgentCtor;
        if (cfg.scheme === 'socks5') {
            ({ SocksProxyAgent: AgentCtor } = require('socks-proxy-agent'));
        } else {
            ({ HttpsProxyAgent: AgentCtor } = require('https-proxy-agent'));
        }
        if (typeof AgentCtor !== 'function') {
            return { ok: false, message: `Proxy backend for "${cfg.scheme}" is not available.` };
        }
        agent = new AgentCtor(constructedUrl);
    } catch (error) {
        return { ok: false, message: `Could not initialize proxy: ${error.message}` };
    }

    const targets = [
        { hostname: 'www.google.com', path: '/generate_204' },
        { hostname: 'www.youtube.com', path: '/' },
        { hostname: 'api.github.com', path: '/' }
    ];

    const started = Date.now();
    let lastError = '';

    for (const target of targets) {
        const result = await probeTarget(target, agent);
        if (result.ok) {
            return { ok: true, latencyMs: Date.now() - started };
        }
        if (result.fatal) {
            return { ok: false, message: result.message };
        }
        lastError = result.message;
    }

    return { ok: false, message: `Proxy test failed: ${lastError || 'all targets unreachable'}` };
}

/** Issue one HEAD through `agent`; resolves { ok, fatal?, message? }. */
function probeTarget(target, agent) {
    return new Promise((resolve) => {
        const options = {
            hostname: target.hostname,
            port: 443,
            path: target.path,
            method: 'HEAD',
            agent,
            timeout: 8000,
            rejectUnauthorized: false
        };
        const req = https.request(options, (res) => {
            // Consume/discard the body to free the socket back to the pool.
            res.resume();
            if (res.statusCode >= 200 && res.statusCode < 500) {
                resolve({ ok: true });
            } else {
                resolve({ ok: false, message: `HTTP ${res.statusCode}` });
            }
        });
        req.on('error', (error) => {
            const msg = String((error && error.message) || error);
            if (/abort|timeout|ETIMEDOUT/i.test(msg)) {
                resolve({ ok: false, fatal: true, message: 'Proxy did not respond within 8s.' });
            } else {
                resolve({ ok: false, message: msg });
            }
        });
        req.on('timeout', () => {
            req.destroy();
            resolve({ ok: false, fatal: true, message: 'Proxy did not respond within 8s.' });
        });
        req.end();
    });
}

/** Drop the cached Agent (call when the saved proxy config changes). */
function clearCache() {
    cachedUrl = null;
    cachedAgent = null;
}

module.exports = {
    getProxyConfig,
    getProxyUrl,
    getProxyAgent,
    getProxyArgs,
    getProxyEnv,
    testProxy,
    clearCache
};
