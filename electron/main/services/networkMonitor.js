/**
 * networkMonitor — continuous internet connectivity monitoring.
 *
 * Periodically probes well-known endpoints to detect online/offline state
 * transitions. On offline → pauses all active aria2c downloads via the
 * download manager. On online → resumes all paused aria2c downloads.
 *
 * This module is NOT proxy-aware in the probe itself — it uses the app's
 * proxy agent (via proxyService) just like the rest of the app, so if a
 * proxy is configured, the probe goes through it. If the proxy is dead,
 * the monitor reports offline, which is the correct behaviour.
 */

const https = require('https');
const { getProxyAgent } = require('./proxyService');
const { broadcast } = require('../utils/broadcast');

const CHECK_INTERVAL_MS = 10_000; // check every 10 seconds so we pause downloads
// before aria2c's internal retries give up during a network outage
const ENDPOINTS = [
    { hostname: 'www.google.com', path: '/generate_204' },
    { hostname: 'www.youtube.com', path: '/' },
    { hostname: '8.8.8.8', path: '/' }
];

// ---- state ----
let _timer = null;
let _online = true; // optimistic default — assume online until first check proves otherwise
let _downloadManager = null;
// Hysteresis counters — the state only flips after several CONSECUTIVE probe
// results, so a single slow/transient probe can't pause every download.
const OFFLINE_THRESHOLD = 3; // 3 failed probes in a row → declare offline
const ONLINE_THRESHOLD = 2;  // 2 successful probes in a row → declare online
let _offlineStreak = 0;
let _onlineStreak = 0;
let _ticking = false;

/**
 * Perform a single connectivity check.
 * Probes each endpoint in order with a 3s timeout each, staggered at 1s intervals.
 * Resolves true if any endpoint responds, false otherwise.
 */
function ping() {
    return new Promise((resolve) => {
        const agent = getProxyAgent();
        let resolved = false;
        let attempts = 0;

        const tryEndpoint = (endpoint) => {
            if (resolved) return;

            const options = {
                hostname: endpoint.hostname,
                port: 443,
                path: endpoint.path,
                method: 'HEAD',
                timeout: 6000,
                rejectUnauthorized: false
            };
            if (agent) options.agent = agent;

            const req = https.request(options, (res) => {
                // Consume the response body to free the socket
                res.resume();
                if (!resolved) {
                    resolved = true;
                    resolve(true);
                }
            });

            req.on('error', () => {
                attempts++;
                if (attempts >= ENDPOINTS.length && !resolved) {
                    resolved = true;
                    resolve(false);
                }
            });

            req.on('timeout', () => {
                req.destroy();
                attempts++;
                if (attempts >= ENDPOINTS.length && !resolved) {
                    resolved = true;
                    resolve(false);
                }
            });

            req.end();
        };

        tryEndpoint(ENDPOINTS[0]);
        setTimeout(() => { if (!resolved) tryEndpoint(ENDPOINTS[1]); }, 2000);
        setTimeout(() => { if (!resolved) tryEndpoint(ENDPOINTS[2]); }, 4000);
        setTimeout(() => { if (!resolved) { resolved = true; resolve(false); } }, 14000);
    });
}

/**
 * Called periodically — checks connectivity and handles state transitions,
 * but only flips state after several consecutive confirmations (hysteresis)
 * so transient slowness on the network doesn't thrash downloads.
 */
async function tick() {
    if (_ticking) return;
    _ticking = true;
    try {
        const online = await ping();
        if (online) {
            _onlineStreak++;
            _offlineStreak = 0;
            if (!_online && _onlineStreak >= ONLINE_THRESHOLD) {
                _online = true;
                console.log('[NetworkMonitor] Connection restored');
                broadcast('network-online', {});
                if (_downloadManager && typeof _downloadManager.resumeAutoPaused === 'function') {
                    const resumed = await _downloadManager.resumeAutoPaused();
                    if (resumed.length > 0) {
                        console.log(`[NetworkMonitor] Resumed ${resumed.length} download(s)`);
                    }
                }
            }
            return;
        }

        _offlineStreak++;
        _onlineStreak = 0;
        if (_online && _offlineStreak >= OFFLINE_THRESHOLD) {
            _online = false;
            console.log('[NetworkMonitor] Connection lost');
            broadcast('network-offline', {});
            if (_downloadManager && typeof _downloadManager.pauseAllDownloads === 'function') {
                const paused = await _downloadManager.pauseAllDownloads('network');
                if (paused.length > 0) {
                    console.log(`[NetworkMonitor] Paused ${paused.length} download(s)`);
                }
            }
        }
    } finally {
        _ticking = false;
    }
}

/**
 * Start periodic connectivity monitoring.
 * @param {object} downloadManager - reference to downloadManager module (for pauseAll/resumeAll)
 */
function startMonitoring(downloadManager) {
    if (_timer) return; // already running
    _downloadManager = downloadManager;

    console.log('[NetworkMonitor] Starting connectivity monitoring (every 10s, with hysteresis)');

    // Do an immediate first check
    tick().catch(() => {});

    _timer = setInterval(() => {
        tick().catch((err) => {
            console.error('[NetworkMonitor] tick error:', err.message);
        });
    }, CHECK_INTERVAL_MS);
}

/**
 * Stop periodic monitoring.
 */
function stopMonitoring() {
    if (_timer) {
        clearInterval(_timer);
        _timer = null;
    }
    _downloadManager = null;
}

/**
 * Return the current known connectivity state.
 */
function isOnline() {
    return _online;
}

module.exports = {
    startMonitoring,
    stopMonitoring,
    isOnline
};
