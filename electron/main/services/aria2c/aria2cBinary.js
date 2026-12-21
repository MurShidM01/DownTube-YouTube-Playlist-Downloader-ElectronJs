const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { getProxyUrl } = require('../proxyService');

// Pinned for determinism. If a newer aria2 is desired, bump this tag + the
// asset filename pattern in ensureAria2c's URL below.
const ARIA2_TAG = 'release-1.37.0';
const ARIA2_WIN_ZIP_URL = `https://github.com/aria2/aria2/releases/download/${ARIA2_TAG}/aria2-1.37.0-win-64bit-build1.zip`;

function findFileRecursive(root, name) {
    const stack = [root];
    while (stack.length) {
        const dir = stack.pop();
        let entries;
        try { entries = fs.readdirSync(dir); } catch { continue; }
        for (const entry of entries) {
            const full = path.join(dir, entry);
            let st;
            try { st = fs.statSync(full); } catch { continue; }
            if (st.isDirectory()) {
                stack.push(full);
            } else if (entry.toLowerCase() === name.toLowerCase()) {
                return full;
            }
        }
    }
    return null;
}

/** Detect an available aria2c. Returns an absolute path or null. */
function getAria2cPath(binPath) {
    if (!binPath) return null;
    const isWin = process.platform === 'win32';
    const localExe = path.join(binPath, isWin ? 'aria2c.exe' : 'aria2c');
    if (fs.existsSync(localExe)) return localExe;

    if (!isWin) {
        try {
            const r = spawnSync('which', ['aria2c'], { encoding: 'utf8' });
            const found = (r.stdout || '').trim();
            if (found) return found;
        } catch {}
    }
    return null;
}

/**
 * Bootstrap aria2c on Windows into bin/. No-op on Linux (returns null — caller
 * keeps Node path). `downloadFn` is the existing Node downloadFile, passed in
 * by DependencyManager to avoid a circular require.
 */
async function ensureAria2c({ binPath, downloadFn, onProgress }) {
    if (!binPath) return null;
    if (process.platform !== 'win32') {
        return getAria2cPath(binPath);
    }

    const existing = getAria2cPath(binPath);
    if (existing) return existing;

    try {
        fs.mkdirSync(binPath, { recursive: true });
    } catch {}

    const zipPath = path.join(binPath, 'aria2.zip');
    const extractDir = path.join(binPath, 'aria2-extract');

    console.log('[aria2c] Bootstrapping aria2c (Windows)...');
    try {
        await downloadFn(ARIA2_WIN_ZIP_URL, zipPath, 'aria2c', onProgress);
    } catch (error) {
        console.error('[aria2c] Failed to download aria2c zip:', error.message);
        try { fs.unlinkSync(zipPath); } catch {}
        return null;
    }

    try {
        const extract = require('extract-zip');
        fs.rmSync(extractDir, { recursive: true, force: true });
        fs.mkdirSync(extractDir, { recursive: true });
        await extract(zipPath, { dir: extractDir, defaultDirMode: 0o755, defaultFileMode: 0o755 });
    } catch (error) {
        console.error('[aria2c] Failed to extract aria2c zip:', error.message);
        try { fs.unlinkSync(zipPath); } catch {}
        try { fs.rmSync(extractDir, { recursive: true, force: true }); } catch {}
        return null;
    }

    const destExe = path.join(binPath, 'aria2c.exe');
    const foundExe = findFileRecursive(extractDir, process.platform === 'win32' ? 'aria2c.exe' : 'aria2c');
    if (!foundExe) {
        console.error('[aria2c] aria2c not found inside the zip archive');
        try { fs.unlinkSync(zipPath); } catch {}
        try { fs.rmSync(extractDir, { recursive: true, force: true }); } catch {}
        return null;
    }

    try {
        if (fs.existsSync(destExe)) fs.unlinkSync(destExe);
        fs.copyFileSync(foundExe, destExe);
        if (process.platform !== 'win32') fs.chmodSync(destExe, 0o755);
    } catch (error) {
        console.error('[aria2c] Failed to place aria2c.exe:', error.message);
        return null;
    } finally {
        try { fs.unlinkSync(zipPath); } catch {}
        try { fs.rmSync(extractDir, { recursive: true, force: true }); } catch {}
    }

    console.log('[aria2c] Bootstrap complete:', destExe);
    return destExe;
}

/** Convert an aria2 size token (e.g. "5.1MiB", "120B", "0B") to bytes. */
function sizeToBytes(token) {
    if (!token) return 0;
    const m = /^([\d.]+)\s*([KMG]?i?B)?$/i.exec(String(token).trim());
    if (!m) return 0;
    const num = parseFloat(m[1]);
    const unit = (m[2] || 'B').toUpperCase();
    const mult = unit.startsWith('K') ? 1024
        : unit.startsWith('M') ? 1024 * 1024
        : unit.startsWith('G') ? 1024 * 1024 * 1024
        : 1;
    return Math.floor(num * mult);
}

function mb(bytes) {
    return (bytes / 1024 / 1024).toFixed(2);
}

const PROGRESS_RE = /\[#\w+\s+([\d.]+[KMG]?i?B)\/([\d.]+[KMG]?i?B)(?:\s*\((\d+)%\))?/i;

/**
 * Drive aria2c to fetch one URL into destPath (used for dependency bootstrap).
 * Honors the proxy (via getProxyUrl -> --all-proxy). Emits the standard
 * onProgress contract. Writes to `${destPath}.tmp` then renames on success.
 */
function downloadWithAria2c({ aria2cPath, url, destPath, name, onProgress }) {
    return new Promise((resolve, reject) => {
        const dir = path.dirname(destPath);
        const base = path.basename(destPath);
        const tmpName = `${base}.tmp`;
        const tmpPath = path.join(dir, tmpName);

        const args = [
            '--console-log-level=notice',
            '--summary-interval=1',
            '--download-result=hide',
            '--timeout=60',
            '--file-allocation=none',
            '--allow-overwrite=true',
            '--split=1',
            '--max-connection-per-server=1',
            '--auto-file-renaming=false',
            '--dir', dir,
            '--out', tmpName,
            url
        ];

        const proxyUrl = getProxyUrl();
        if (proxyUrl) args.unshift('--all-proxy', proxyUrl);

        console.log(`[aria2c] Downloading ${name}: ${url}`);
        console.log(`[aria2c]   -> ${destPath}`);

        const proc = spawn(aria2cPath, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });

        let activityTimeout;
        let finished = false;
        let lastProgressUpdate = 0;
        let totalBytes = 0;
        let downloadedBytes = 0;

        const resetActivityTimeout = () => {
            if (activityTimeout) clearTimeout(activityTimeout);
            activityTimeout = setTimeout(() => {
                if (finished) return;
                finished = true;
                try { proc.kill('SIGKILL'); } catch {}
                try { fs.unlinkSync(tmpPath); } catch {}
                reject(new Error(`Download timeout: No data received for ${name}`));
            }, 60000);
        };

        const emitProgress = (percent) => {
            const now = Date.now();
            if (now - lastProgressUpdate < 500 && percent < 100) return;
            lastProgressUpdate = now;
            if (onProgress && Number.isFinite(percent)) {
                onProgress({
                    name,
                    progress: percent,
                    downloadedBytes,
                    totalBytes,
                    downloadedMB: mb(downloadedBytes),
                    totalMB: mb(totalBytes)
                });
            }
        };

        resetActivityTimeout();

        proc.stdout.on('data', (chunk) => {
            const text = chunk.toString();
            const m = PROGRESS_RE.exec(text);
            if (m) {
                downloadedBytes = sizeToBytes(m[1]);
                totalBytes = sizeToBytes(m[2]);
                let percent = m[3] ? parseInt(m[3], 10) : 0;
                if ((!m[3] || Number.isNaN(percent))) {
                    percent = totalBytes > 0 ? Math.floor((downloadedBytes / totalBytes) * 100) : 0;
                }
                emitProgress(percent);
                resetActivityTimeout();
            }
        });

        let stderrText = '';
        proc.stderr.on('data', (chunk) => { stderrText += chunk.toString(); });

        proc.on('close', (code) => {
            if (activityTimeout) clearTimeout(activityTimeout);
            if (finished) return;
            finished = true;

            if (code !== 0) {
                try { fs.unlinkSync(tmpPath); } catch {}
                reject(new Error(`aria2c exited with code ${code} for ${name}${stderrText ? ': ' + stderrText.trim().split('\n').pop() : ''}`));
                return;
            }

            try {
                if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
                fs.renameSync(tmpPath, destPath);
                if (process.platform !== 'win32') fs.chmodSync(destPath, 0o755);
                console.log(`[aria2c] Successfully downloaded: ${name}`);
                const finalSize = fs.statSync(destPath).size;
                onProgress && onProgress({
                    name, progress: 100,
                    downloadedBytes: totalBytes || finalSize,
                    totalBytes,
                    downloadedMB: mb(totalBytes || finalSize),
                    totalMB: mb(totalBytes)
                });
                resolve(destPath);
            } catch (error) {
                try { fs.unlinkSync(tmpPath); } catch {}
                reject(new Error(`Failed to save ${name}: ${error.message}`));
            }
        });

        proc.on('error', (error) => {
            if (activityTimeout) clearTimeout(activityTimeout);
            if (finished) return;
            finished = true;
            try { fs.unlinkSync(tmpPath); } catch {}
            reject(new Error(`aria2c failed to start for ${name}: ${error.message}`));
        });
    });
}

module.exports = {
    ARIA2_TAG,
    findFileRecursive,
    getAria2cPath,
    ensureAria2c,
    sizeToBytes,
    downloadWithAria2c
};
