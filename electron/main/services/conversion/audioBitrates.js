const MP3_BITRATES = [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const DEFAULT_MP3_BITRATE = 128;

/**
 * Snap any requested MP3 bitrate to the nearest standard MP3 bitrate so
 * keypad/feature phones always receive a bitrate they can play (e.g. 129 → 128).
 */
function normalizeMp3Bitrate(kbps) {
    const n = Number(kbps);
    if (!Number.isFinite(n) || n <= 0) return DEFAULT_MP3_BITRATE;
    let best = DEFAULT_MP3_BITRATE;
    let bestDiff = Math.abs(best - n);
    for (const rate of MP3_BITRATES) {
        const diff = Math.abs(rate - n);
        if (diff < bestDiff) {
            best = rate;
            bestDiff = diff;
        }
    }
    return best;
}

module.exports = {
    MP3_BITRATES,
    DEFAULT_MP3_BITRATE,
    normalizeMp3Bitrate
};
