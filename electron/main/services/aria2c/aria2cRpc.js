const crypto = require('crypto');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');
const { getProxyUrl } = require('../proxyService');
const { getAria2cPath } = require('./aria2cBinary');

// --- daemon state (module-level singleton) ---
let daemonState = null; // { process, port, secret, aria2cPath }

let _rpcId = 0;
function rpcCall(port, secret, method, params) {
    return new Promise((resolve, reject) => {
        const body = JSON.stringify({
            jsonrpc: '2.0',
            id: ++_rpcId,
            method,
            params: secret ? [`token:${secret}`, ...(params || [])] : (params || [])
        });
        const options = {
            hostname: '127.0.0.1',
            port,
            path: '/jsonrpc',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(body)
            },
            timeout: 10000
        };
        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', (chunk) => { data += chunk.toString(); });
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(data);
                    if (parsed.error) {
                        reject(new Error(`aria2 RPC error [${parsed.error.code}]: ${parsed.error.message}`));
                    } else {
                        resolve(parsed.result);
                    }
                } catch (e) {
                    reject(new Error(`aria2 RPC parse error: ${e.message}, body: ${data.slice(0, 200)}`));
                }
            });
        });
        req.on('error', reject);
        req.on('timeout', () => { req.destroy(); reject(new Error('aria2 RPC timeout')); });
        req.write(body);
        req.end();
    });
}

function findFreePort() {
    return new Promise((resolve, reject) => {
        const server = net.createServer();
        server.on('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const { port } = server.address();
            server.close(() => resolve(port));
        });
    });
}

/**
 * Start aria2c as a background RPC daemon with a random port + secret.
 * Polls the RPC endpoint until it responds, so we don't rely on log parsing.
 */
function startDaemon(binPath) {
    if (daemonState && daemonState.process) {
        try {
            process.kill(daemonState.process.pid, 0);
            return Promise.resolve(daemonState);
        } catch {}
        daemonState = null;
    }

    const aria2cPath = getAria2cPath(binPath);
    if (!aria2cPath) return Promise.reject(new Error('aria2c not available'));

    return findFreePort().then((port) => new Promise((resolve, reject) => {
        const secret = crypto.randomBytes(24).toString('hex');
        const args = [
            '--enable-rpc',
            `--rpc-listen-port=${port}`,
            '--rpc-listen-all=false',
            `--rpc-secret=${secret}`,
            '--console-log-level=notice',
            '--file-allocation=none',
            '--continue=true',
            '--allow-overwrite=true',
            '--auto-file-renaming=false',
            '--connect-timeout=20',
            '--timeout=120',
            '--max-tries=10',
            '--retry-wait=10',
            '--max-connection-per-server=4',
            '--split=4',
            '--min-split-size=5M',
            '--human-readable=true'
        ];

        const proxyUrl = getProxyUrl();
        if (proxyUrl) args.push('--all-proxy', proxyUrl);

        const proc = spawn(aria2cPath, args, {
            stdio: ['ignore', 'pipe', 'pipe'],
            detached: false,
            windowsHide: true
        });

        let settled = false;
        let stderrBuf = '';
        let pollTimer = null;
        let deadline = null;

        const cleanupTimers = () => {
            if (pollTimer) clearInterval(pollTimer);
            if (deadline) clearTimeout(deadline);
        };

        const fail = (message) => {
            if (settled) return;
            settled = true;
            cleanupTimers();
            try { proc.kill(); } catch {}
            daemonState = null;
            reject(new Error(message));
        };

        deadline = setTimeout(() => {
            fail('aria2c daemon failed to start within 15s');
        }, 15000);

        proc.stderr.on('data', (chunk) => { stderrBuf += chunk.toString(); });
        proc.on('error', (err) => fail(`aria2c daemon failed: ${err.message}`));
        proc.on('close', (code) => {
            if (settled) {
                if (daemonState && daemonState.process === proc) daemonState = null;
                console.log('[aria2c] RPC daemon stopped');
                return;
            }
            fail(`aria2c daemon exited early (code ${code}): ${stderrBuf.slice(0, 300)}`);
        });

        pollTimer = setInterval(async () => {
            if (settled) return;
            try {
                await rpcCall(port, secret, 'aria2.getVersion', []);
                if (settled) return;
                settled = true;
                cleanupTimers();
                daemonState = { process: proc, port, secret, aria2cPath };
                console.log(`[aria2c] RPC daemon started on port ${port}`);
                resolve(daemonState);
            } catch {
                // not ready yet
            }
        }, 250);
    }));
}

async function stopDaemon() {
    if (!daemonState) return;
    const { process: proc, port, secret } = daemonState;
    try {
        await rpcCall(port, secret, 'aria2.shutdown', []);
    } catch {}
    return new Promise((resolve) => {
        const killTimer = setTimeout(() => {
            try { proc.kill('SIGKILL'); } catch {}
            daemonState = null;
            resolve();
        }, 3000);
        proc.once('close', () => {
            clearTimeout(killTimer);
            daemonState = null;
            resolve();
        });
    });
}

function daemonPort() {
    return daemonState ? daemonState.port : 0;
}

function requireDaemon() {
    if (!daemonState?.port) throw new Error('aria2c RPC daemon not running');
    return daemonState;
}

async function addDownload({ uri, dir, out, name, referer, headers }) {
    const { port, secret } = requireDaemon();
    const options = {
        dir,
        out,
        continue: 'true',
        allowOverwrite: 'true',
        autoFileRenaming: 'false',
        maxConnectionPerServer: '4',
        split: '4'
    };
    if (referer) options.referer = referer;
    if (headers && headers.length > 0) options.header = headers;

    console.log(`[aria2c-RPC] addDownload: ${name || out} -> ${dir}`);
    const result = await rpcCall(port, secret, 'aria2.addUri', [[uri], options]);
    return { gid: result };
}

async function pauseDownload(gid) {
    const { port, secret } = requireDaemon();
    await rpcCall(port, secret, 'aria2.pause', [gid]);
    return { ok: true };
}

async function unpauseDownload(gid) {
    const { port, secret } = requireDaemon();
    await rpcCall(port, secret, 'aria2.unpause', [gid]);
    return { ok: true };
}

async function removeDownload(gid) {
    const { port, secret } = requireDaemon();
    try {
        await rpcCall(port, secret, 'aria2.forceRemove', [gid]);
    } catch {}
    try {
        await rpcCall(port, secret, 'aria2.removeDownloadResult', [gid]);
    } catch {}
    return { ok: true };
}

async function getStatus(gid) {
    const { port, secret } = requireDaemon();
    const s = await rpcCall(port, secret, 'aria2.tellStatus', [gid]);
    return {
        gid: s.gid,
        status: s.status,
        totalLength: parseInt(s.totalLength, 10) || 0,
        completedLength: parseInt(s.completedLength, 10) || 0,
        downloadSpeed: parseInt(s.downloadSpeed, 10) || 0,
        errorMessage: s.errorMessage || ''
    };
}

module.exports = {
    startDaemon,
    stopDaemon,
    daemonPort,
    addDownload,
    pauseDownload,
    unpauseDownload,
    removeDownload,
    getStatus
};
