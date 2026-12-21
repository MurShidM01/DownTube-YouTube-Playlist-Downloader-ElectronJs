const { getProxyArgs } = require('../proxyService');
const { getJsRuntimeArgs, runYtDlpWithFallback } = require('../ytdlpRuntime');

function isHlsUrl(url) {
    return /\/manifest\/hls_playlist|\/hls_playlist\/|\.m3u8(\?|$)/i.test(String(url || ''));
}

/**
 * Resolve direct media URL(s) for a video with yt-dlp -g.
 * For single-format downloads returns one URL.
 * For DASH (video + audio separated) returns [videoUrl, audioUrl].
 */
async function resolveMediaUrl({ ytdlpPath, url, format, quality, cookiesArgs }) {
    const normalizedFormat = String(format || 'mp4').toLowerCase();
    const isMp3 = normalizedFormat === 'mp3';
    const is3gp = normalizedFormat === '3gp';

    let fmt;
    if (isMp3) {
        fmt = 'bestaudio[protocol^=http]/bestaudio/best[protocol^=http]/best';
    } else if (is3gp) {
        // 3GP is transcoded down to 176x144 afterwards — cap source at 360p.
        fmt = 'bestvideo[ext=mp4][protocol^=http][height<=360]+bestaudio[ext=m4a][protocol^=http]/bestvideo[protocol^=http][height<=360]+bestaudio[protocol^=http]/best[ext=mp4][protocol^=http][height<=360]/best[height<=360][ext=mp4]/best[height<=360]/best';
    } else if (quality && /^(144|240|360|480|720|1080|1440|2160)p?$/i.test(String(quality))) {
        const h = String(quality).replace(/[^0-9]/g, '');
        fmt = `bestvideo[ext=mp4][protocol^=http][height<=${h}]+bestaudio[ext=m4a][protocol^=http]/bestvideo[protocol^=http][height<=${h}]+bestaudio[protocol^=http]/best[ext=mp4][protocol^=http][height<=${h}]/best[height<=${h}][ext=mp4]/best[height<=${h}]/best`;
    } else {
        fmt = 'bestvideo[ext=mp4][protocol^=http]+bestaudio[ext=m4a][protocol^=http]/bestvideo[protocol^=http]+bestaudio[protocol^=http]/best[ext=mp4][protocol^=http]/best[ext=mp4]/best';
    }

    const args = [
        '--skip-download',
        '--no-playlist',
        '-g',
        '-f', fmt,
        '--no-cache-dir',
        ...getJsRuntimeArgs(),
        ...(cookiesArgs || []),
        ...getProxyArgs(),
        url
    ];

    console.log(`[resolveMediaUrl] Resolving URL for format ${fmt}...`);

    const { code, stdout, stderr } = await runYtDlpWithFallback(ytdlpPath, args, {
        timeoutMs: 60000,
        inactivityMs: 45000
    });

    if (code !== 0) {
        const tail = String(stderr || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(-3).join('; ');
        throw new Error(`yt-dlp URL resolution failed: ${tail || 'exit ' + code}`);
    }

    const lines = stdout.trim().split(/\r?\n/).filter(Boolean);
    const urls = lines.filter((l) => l.startsWith('http'));
    if (urls.length === 0) {
        throw new Error('yt-dlp returned no media URLs');
    }
    if (urls.some(isHlsUrl)) {
        // aria2c cannot download HLS manifests — let the yt-dlp engine handle it.
        throw new Error('HLS stream requires the yt-dlp download engine');
    }
    console.log(`[resolveMediaUrl] Got ${urls.length} URL(s)`);
    return {
        urls: urls.slice(0, 2),
        isDash: urls.length > 1
    };
}

module.exports = { resolveMediaUrl };
