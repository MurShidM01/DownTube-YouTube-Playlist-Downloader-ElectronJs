function buildAppMode(depStatus = {}) {
    const offline = !!depStatus.offline;
    const ffmpegAvailable = !!depStatus.ffmpegAvailable;
    const converterOnly = offline && ffmpegAvailable;
    return { offline, converterOnly, ffmpegAvailable };
}

module.exports = { buildAppMode };
