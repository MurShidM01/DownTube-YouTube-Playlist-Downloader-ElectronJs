const { spawn } = require('child_process');
const { getProxyEnv } = require('./proxyService');

/**
 * Shared yt-dlp runtime helpers.
 *
 * The app ships Electron, not Node.js, so we point yt-dlp's JS runtime at the
 * Electron executable and run it as Node via ELECTRON_RUN_AS_NODE=1. This works
 * in both development (electron.exe) and packaged builds (DownTube.exe).
 */
function getJsRuntimeArgs() {
    const runtimePath = process.execPath;
    if (!runtimePath) return [];
    return ['--js-runtimes', `node:${runtimePath}`];
}

/**
 * YouTube's default player clients periodically trigger "Sign in to confirm
 * you're not a bot" for logged-out requests. The web_embedded client still
 * serves formats without cookies (up to 1080p), so we retry with it before
 * asking the user to configure cookies.
 */
const YOUTUBE_FALLBACK_CLIENTS = 'web_embedded';

function getYoutubeFallbackArgs() {
    return ['--extractor-args', `youtube:player_client=${YOUTUBE_FALLBACK_CLIENTS}`];
}

function isBotCheckError(text) {
    return /sign in to confirm|confirm you.{0,3}re not a bot|please sign in|use --cookies/i.test(String(text || ''));
}

function withExtraArgsBeforeUrl(args, extraArgs) {
    if (!Array.isArray(args) || args.length === 0) return extraArgs;
    return [...args.slice(0, -1), ...extraArgs, args[args.length - 1]];
}

function getYtDlpEnv(extra = {}) {
    return {
        ...process.env,
        ...getProxyEnv(),
        ELECTRON_RUN_AS_NODE: '1',
        ...extra
    };
}

/**
 * Spawn yt-dlp with a hard timeout and an inactivity timeout.
 * Resolves { code, stdout, stderr }; rejects on spawn failure or timeout.
 */
function runYtDlp(ytdlpPath, args, { timeoutMs = 60000, inactivityMs = 60000 } = {}) {
    return new Promise((resolve, reject) => {
        if (!ytdlpPath) {
            reject(new Error('yt-dlp is not available. Please restart the app so it can be downloaded.'));
            return;
        }

        let proc;
        try {
            proc = spawn(ytdlpPath, args, {
                stdio: ['ignore', 'pipe', 'pipe'],
                env: getYtDlpEnv(),
                windowsHide: true
            });
        } catch (error) {
            reject(new Error(`yt-dlp failed to start: ${error.message}`));
            return;
        }

        let stdout = '';
        let stderr = '';
        let settled = false;
        let timer = null;

        const armTimer = (ms, message) => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => {
                if (settled) return;
                settled = true;
                try { proc.kill(); } catch {}
                reject(new Error(message));
            }, ms);
        };

        const resetInactivity = () => {
            if (inactivityMs > 0) {
                armTimer(inactivityMs, `yt-dlp timed out (no output for ${Math.round(inactivityMs / 1000)}s)`);
            }
        };

        if (timeoutMs > 0) {
            armTimer(timeoutMs, `yt-dlp timed out after ${Math.round(timeoutMs / 1000)}s`);
        }

        proc.stdout.on('data', (chunk) => {
            stdout += chunk.toString();
            resetInactivity();
        });
        proc.stderr.on('data', (chunk) => {
            stderr += chunk.toString();
            resetInactivity();
        });
        proc.on('error', (error) => {
            if (settled) return;
            settled = true;
            if (timer) clearTimeout(timer);
            reject(new Error(`yt-dlp failed to start: ${error.message}`));
        });
        proc.on('close', (code) => {
            if (settled) return;
            settled = true;
            if (timer) clearTimeout(timer);
            resolve({ code, stdout, stderr });
        });
    });
}

/**
 * Run yt-dlp and, if YouTube responds with a bot-check / sign-in error,
 * retry once using the fallback player client.
 */
async function runYtDlpWithFallback(ytdlpPath, args, options = {}) {
    const first = await runYtDlp(ytdlpPath, args, options);
    if (first.code === 0 || !isBotCheckError(first.stderr)) {
        return first;
    }
    const fallbackArgs = withExtraArgsBeforeUrl(args, getYoutubeFallbackArgs());
    const second = await runYtDlp(ytdlpPath, fallbackArgs, options);
    return { ...second, usedFallback: true, firstStderr: first.stderr };
}

module.exports = {
    getJsRuntimeArgs,
    getYtDlpEnv,
    runYtDlp,
    runYtDlpWithFallback,
    getYoutubeFallbackArgs,
    withExtraArgsBeforeUrl,
    isBotCheckError
};
