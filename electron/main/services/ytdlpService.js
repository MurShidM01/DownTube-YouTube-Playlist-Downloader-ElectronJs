const ErrorHandler = require('./errorHandler');
const RetryManager = require('./retryManager');
const { findExecutable } = require('./dependencyService');
const { getCookiesArgs } = require('./settingsService');
const { getProxyArgs } = require('./proxyService');
const { getJsRuntimeArgs, runYtDlpWithFallback } = require('./ytdlpRuntime');

function getYtDlpPath() {
    return findExecutable(process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
}

function isPlaylistUrl(rawUrl) {
    try {
        const url = new URL(rawUrl);
        const pathname = url.pathname.toLowerCase();
        if (pathname.startsWith('/playlist')) return true;
        const hasVideoId = url.searchParams.has('v')
            || pathname.startsWith('/shorts/')
            || pathname.startsWith('/live/')
            || pathname.startsWith('/embed/');
        return url.searchParams.has('list') && !hasVideoId;
    } catch {
        return false;
    }
}

function pickThumbnail(json) {
    if (json?.thumbnail) return json.thumbnail;
    if (Array.isArray(json?.thumbnails) && json.thumbnails.length) {
        const last = json.thumbnails[json.thumbnails.length - 1];
        return last?.url || json.thumbnails[0]?.url;
    }
    return '';
}

function pickPlaylistThumbnail(json) {
    const thumb = pickThumbnail(json);
    if (thumb) return thumb;
    if (Array.isArray(json?.entries) && json.entries.length) {
        const first = json.entries.find((e) => e && (e.id || e.url)) || json.entries[0];
        const id = first?.id || '';
        if (id) return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
    }
    return '';
}

function summarizeStderr(stderr, fallback) {
    const lines = String(stderr || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    return lines.slice(-3).join('; ') || fallback;
}

async function probeFormats(url) {
    const ytdlpPath = getYtDlpPath();
    const args = [
        '-F',
        '--no-playlist',
        ...getProxyArgs(),
        ...getCookiesArgs(),
        ...getJsRuntimeArgs(),
        url
    ];
    const { code, stdout, stderr } = await runYtDlpWithFallback(ytdlpPath, args, {
        timeoutMs: 45000,
        inactivityMs: 30000
    });
    if (code !== 0) {
        throw new Error(summarizeStderr(stderr, `yt-dlp exited with code ${code}`));
    }

    const videoFormats = [];
    const audioFormats = [];
    for (const line of stdout.split(/\r?\n/)) {
        const mVideo = line.match(/^(\s*\d+)\s+\S+\s+mp4\s+(\d+)x(\d+)/i);
        if (mVideo) {
            videoFormats.push({ itag: mVideo[1].trim(), height: parseInt(mVideo[3], 10) });
            continue;
        }
        if (/audio only/i.test(line)) {
            const idMatch = line.match(/^(\s*\d+)/);
            const kbMatch = line.match(/(\d+)\s*k(?!i|\s*h)/i);
            if (idMatch && kbMatch) {
                const kbps = parseInt(kbMatch[1], 10);
                if (!Number.isNaN(kbps)) audioFormats.push({ itag: idMatch[1].trim(), kbps });
            }
        }
    }
    const heights = Array.from(new Set(videoFormats.map((v) => v.height).filter(Boolean))).sort((a, b) => a - b);
    const kbpsList = Array.from(new Set(audioFormats.map((a) => a.kbps).filter(Boolean))).sort((a, b) => a - b);
    return { ok: true, videoHeights: heights, audioKbps: kbpsList };
}

async function handleProbeFormats(url) {
    try {
        await ErrorHandler.validateUrl(url);
        return await RetryManager.withRetry(() => probeFormats(url), 2, 1000);
    } catch (error) {
        await ErrorHandler.handleError(error, 'probe-formats');
        return {
            ok: false,
            message: ErrorHandler.getErrorMessage(error),
            errorType: error.type || ErrorHandler.errorTypes.UNKNOWN
        };
    }
}

async function fetchJson(ytdlpPath, args) {
    const { code, stdout, stderr } = await runYtDlpWithFallback(ytdlpPath, args, {
        timeoutMs: 90000,
        inactivityMs: 45000
    });
    if (code !== 0) {
        throw new Error(summarizeStderr(stderr, 'yt-dlp failed'));
    }
    try {
        return JSON.parse(stdout || '{}');
    } catch {
        throw new Error('Failed to parse video information. The URL may be invalid or the video may be unavailable.');
    }
}

async function handleFetchInfo(url) {
    try {
        await ErrorHandler.validateUrl(url);

        return await RetryManager.withRetry(async () => {
            const ytdlpPath = getYtDlpPath();
            const cookiesArgs = getCookiesArgs();
            const hasCookies = cookiesArgs.length > 0;
            const commonArgs = [...getProxyArgs(), ...cookiesArgs, ...getJsRuntimeArgs()];

            if (!ytdlpPath) {
                throw ErrorHandler.createError(
                    ErrorHandler.errorTypes.PROCESS,
                    'yt-dlp not found. Please ensure the application is properly installed.',
                    {},
                    false
                );
            }

            try {
                if (isPlaylistUrl(url)) {
                    const flat = await fetchJson(ytdlpPath, [...commonArgs, '-J', '--flat-playlist', url]);
                    const entries = (Array.isArray(flat.entries) ? flat.entries : [])
                        .filter((e) => e && e.id && e._type !== 'playlist')
                        .map((e) => ({
                            id: e.id,
                            url: e.url || `https://www.youtube.com/watch?v=${e.id}`,
                            title: e.title || `Video ${e.id}`
                        }));
                    return {
                        ok: true,
                        type: 'playlist',
                        count: entries.length,
                        title: flat.title || '',
                        uploader: flat.uploader || flat.channel || '',
                        thumbnail: pickPlaylistThumbnail(flat),
                        entries
                    };
                }

                const full = await fetchJson(ytdlpPath, [...commonArgs, '-J', '--no-playlist', url]);
                return {
                    ok: true,
                    type: 'video',
                    count: 1,
                    title: full.title || '',
                    uploader: full.uploader || full.channel || '',
                    duration: full.duration || 0,
                    viewCount: full.view_count || 0,
                    thumbnail: pickThumbnail(full)
                };
            } catch (err) {
                const errMsg = err?.message || String(err);
                if (/sign in/i.test(errMsg)) {
                    const signInError = new Error(hasCookies
                        ? 'This video requires signing in to YouTube. Your cookies may be expired. Refresh them in Settings.'
                        : 'This video requires signing in to YouTube. Add cookies in Settings to continue.');
                    signInError.noRetry = true;
                    throw signInError;
                }
                throw err;
            }
        }, 2, 1000);
    } catch (error) {
        await ErrorHandler.handleError(error, 'fetch-info');
        return {
            ok: false,
            message: ErrorHandler.getErrorMessage(error),
            errorType: error.type || ErrorHandler.errorTypes.UNKNOWN
        };
    }
}

module.exports = {
    handleProbeFormats,
    handleFetchInfo,
    isPlaylistUrl
};
