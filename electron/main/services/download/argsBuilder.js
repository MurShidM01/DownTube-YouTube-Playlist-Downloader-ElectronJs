const { getProxyArgs } = require('../proxyService');
const { getJsRuntimeArgs } = require('../ytdlpRuntime');
const { normalizeMp3Bitrate } = require('../conversion/audioBitrates');

function buildYtDlpArgs({ url, format, outputPattern, ffmpegLoc, quality, abrKbps, playlistStart, playlistEnd, cookiesArgs }) {
    const normalizedFormat = String(format || 'mp4').toLowerCase();
    const isMp3 = normalizedFormat === 'mp3';
    const is3gp = normalizedFormat === '3gp';
    const baseArgs = [
        '--newline',
        '--progress',
        '--continue',
        '--no-abort-on-unavailable-fragment',
        '--windows-filenames',
        '--no-part',
        '--no-keep-fragments',
        '--progress-template',
        'download:%(progress._percent_str)s|%(progress._total_bytes_str)s|%(progress._speed_str)s|%(progress._eta_str)s',
        '--progress-template',
        'postprocess:%(progress._percent_str)s',
        ...getProxyArgs(),
        ...getJsRuntimeArgs(),
        ...(cookiesArgs || []),
        '-o',
        outputPattern
    ];
    if (ffmpegLoc) {
        baseArgs.push('--ffmpeg-location', ffmpegLoc);
    }

    let formatSelector = 'bv*[ext=mp4]+ba[ext=m4a]/bv*+ba/b[ext=mp4]/b';
    if (quality && /^(144|240|360|480|720|1080|1440|2160)p?$/i.test(String(quality))) {
        const h = String(quality).replace(/[^0-9]/g, '');
        formatSelector = `bv*[ext=mp4][height<=${h}]+ba[ext=m4a]/bv*[height<=${h}]+ba/b[height<=${h}][ext=mp4]/b[height<=${h}]/best[height<=${h}]/best`;
    } else if (is3gp) {
        // 3GP is transcoded down to 176x144 afterwards — no need to fetch 4K.
        formatSelector = 'bv*[ext=mp4][height<=360]+ba[ext=m4a]/bv*[height<=360]+ba/b[height<=360][ext=mp4]/b[height<=360]/best[height<=360]/best';
    }

    const rangeArgs = [];
    if (playlistStart && Number(playlistStart) > 0) rangeArgs.push('--playlist-start', String(playlistStart));
    if (playlistEnd && Number(playlistEnd) > 0) rangeArgs.push('--playlist-end', String(playlistEnd));
    const playlistGuard = rangeArgs.length === 0 ? ['--no-playlist'] : [];

    const mp4Args = [
        ...baseArgs,
        ...rangeArgs,
        ...playlistGuard,
        '-f', formatSelector,
        '--merge-output-format', 'mp4',
        url
    ];

    const targetAbr = `${normalizeMp3Bitrate(abrKbps)}K`;
    const mp3Args = [
        ...baseArgs,
        ...rangeArgs,
        ...playlistGuard,
        '-x', '--audio-format', 'mp3', '--audio-quality', targetAbr,
        url
    ];

    return { isMp3, is3gp, args: isMp3 ? mp3Args : mp4Args };
}

module.exports = { buildYtDlpArgs };
