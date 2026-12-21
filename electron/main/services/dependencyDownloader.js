const fs = require('fs');
const https = require('https');
const { URL } = require('url');
const { getProxyAgent } = require('./proxyService');
const { getAria2cPath, downloadWithAria2c } = require('./aria2cService');

const MAX_REDIRECTS = 10;

/**
 * Download a file through Node's https module with proxy support, redirect
 * limit, activity timeout, and Content-Length verification.
 * `state` is the DependencyManager instance (uses isDownloading/downloadProgress).
 */
function downloadFileViaNode(state, url, destPath, name, onProgress) {
    return new Promise((resolve, reject) => {
        if (state.isDownloading.get(name)) {
            reject(new Error(`${name} is already being downloaded`));
            return;
        }

        state.isDownloading.set(name, true);
        state.downloadProgress.set(name, 0);

        let settled = false;
        const cleanup = () => {
            state.isDownloading.delete(name);
        };
        const fail = (error, tempPath) => {
            if (settled) return;
            settled = true;
            cleanup();
            if (tempPath) {
                try { fs.unlinkSync(tempPath); } catch {}
            }
            reject(error);
        };

        console.log(`[DependencyManager] Starting download: ${name}`);
        console.log(`  From: ${url}`);
        console.log(`  To: ${destPath}`);

        const parsedUrl = new URL(url);
        const proxyAgent = getProxyAgent();

        const makeRequest = (requestUrl, redirectCount = 0) => {
            const options = {
                hostname: requestUrl.hostname,
                port: requestUrl.port || 443,
                path: requestUrl.pathname + requestUrl.search,
                method: 'GET',
                headers: {
                    'User-Agent': 'DownTube-DependencyManager/1.0'
                }
            };
            if (proxyAgent) options.agent = proxyAgent;

            const req = https.request(options, (res) => {
                if ([301, 302, 303, 307, 308].includes(res.statusCode)) {
                    res.resume();
                    if (redirectCount >= MAX_REDIRECTS) {
                        fail(new Error(`Too many redirects while downloading ${name}`));
                        return;
                    }
                    const redirectUrl = new URL(res.headers.location, requestUrl);
                    console.log(`[DependencyManager] Following redirect to: ${redirectUrl.href}`);
                    makeRequest(redirectUrl, redirectCount + 1);
                    return;
                }

                if (res.statusCode !== 200) {
                    res.resume();
                    fail(new Error(`Failed to download ${name}: HTTP ${res.statusCode}`));
                    return;
                }

                const totalBytes = parseInt(res.headers['content-length'], 10);
                let downloadedBytes = 0;
                let lastProgressUpdate = Date.now();
                let responseEnded = false;
                let activityTimeout = null;

                const tempPath = `${destPath}.tmp`;
                const fileStream = fs.createWriteStream(tempPath);

                const resetActivityTimeout = () => {
                    if (activityTimeout) clearTimeout(activityTimeout);
                    activityTimeout = setTimeout(() => {
                        console.error(`[DependencyManager] No data received for 60 seconds, aborting ${name}`);
                        req.destroy();
                        try { fileStream.destroy(); } catch {}
                        fail(new Error(`Download timeout: No data received for ${name}`), tempPath);
                    }, 60000);
                };
                resetActivityTimeout();

                res.on('data', (chunk) => {
                    resetActivityTimeout();
                    downloadedBytes += chunk.length;
                    const now = Date.now();
                    if (totalBytes && (now - lastProgressUpdate > 500 || downloadedBytes === totalBytes)) {
                        lastProgressUpdate = now;
                        const progress = Math.min(100, Math.floor((downloadedBytes / totalBytes) * 100));
                        state.downloadProgress.set(name, progress);
                        if (onProgress) {
                            onProgress({
                                name,
                                progress,
                                downloadedBytes,
                                totalBytes,
                                downloadedMB: (downloadedBytes / 1024 / 1024).toFixed(2),
                                totalMB: (totalBytes / 1024 / 1024).toFixed(2)
                            });
                        }
                    }
                });

                res.on('end', () => { responseEnded = true; });
                res.pipe(fileStream);

                fileStream.on('finish', () => {
                    if (activityTimeout) clearTimeout(activityTimeout);
                    fileStream.close(() => {
                        if (settled) return;
                        if (!responseEnded) {
                            fail(new Error(`Download interrupted for ${name}`), tempPath);
                            return;
                        }
                        if (Number.isFinite(totalBytes) && totalBytes > 0 && downloadedBytes !== totalBytes) {
                            fail(new Error(`Incomplete download for ${name}: got ${downloadedBytes} of ${totalBytes} bytes`), tempPath);
                            return;
                        }
                        try {
                            if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
                            fs.renameSync(tempPath, destPath);
                            if (process.platform !== 'win32') fs.chmodSync(destPath, 0o755);
                            console.log(`[DependencyManager] Successfully downloaded: ${name}`);
                            settled = true;
                            cleanup();
                            state.downloadProgress.delete(name);
                            resolve(destPath);
                        } catch (error) {
                            fail(new Error(`Failed to save ${name}: ${error.message}`), tempPath);
                        }
                    });
                });

                fileStream.on('error', (error) => {
                    if (activityTimeout) clearTimeout(activityTimeout);
                    fail(new Error(`File write error for ${name}: ${error.message}`), tempPath);
                });

                res.on('error', (error) => {
                    if (activityTimeout) clearTimeout(activityTimeout);
                    try { fileStream.destroy(); } catch {}
                    fail(new Error(`Stream error for ${name}: ${error.message}`), tempPath);
                });
            });

            req.on('error', (error) => {
                fail(new Error(`Network error downloading ${name}: ${error.message}`));
            });
            req.end();
        };

        makeRequest(parsedUrl);
    });
}

/**
 * Download a file, preferring aria2c when available. Falls back to the Node
 * path for bootstrapping aria2c itself or when no aria2c is installed.
 */
async function downloadFile(state, url, destPath, name, onProgress) {
    const aria2cPath = getAria2cPath(state.binPath);
    const useAria2c = aria2cPath && name !== 'aria2c';
    if (!useAria2c) {
        if (name === 'aria2c') console.log('[aria2c bootstrap] aria2c not yet available, using Node path to fetch it');
        return downloadFileViaNode(state, url, destPath, name, onProgress);
    }

    if (state.isDownloading.get(name)) {
        throw new Error(`${name} is already being downloaded`);
    }
    state.isDownloading.set(name, true);
    state.downloadProgress.set(name, 0);

    try {
        const result = await downloadWithAria2c({ aria2cPath, url, destPath, name, onProgress });
        state.isDownloading.delete(name);
        state.downloadProgress.delete(name);
        return result;
    } catch (error) {
        state.isDownloading.delete(name);
        state.downloadProgress.delete(name);
        try {
            if (fs.existsSync(destPath) && fs.statSync(destPath).size > 0) {
                console.log(`[DependencyManager] ${name} file present despite aria2c error; keeping it.`);
                return destPath;
            }
        } catch {}
        console.warn(`[DependencyManager] aria2c failed for ${name}: ${error.message}. Falling back to Node path.`);
        return downloadFileViaNode(state, url, destPath, name, onProgress);
    }
}

module.exports = { downloadFileViaNode, downloadFile };
