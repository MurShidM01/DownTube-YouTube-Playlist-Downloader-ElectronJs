const fs = require('fs');
const path = require('path');

function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Remove yt-dlp fragment/temp leftovers that belong to one output base name. */
function cleanupResidualFiles(baseName, dirPath) {
    if (!baseName || !dirPath) return;
    let files;
    try {
        files = fs.readdirSync(dirPath);
    } catch {
        return;
    }
    const escaped = escapeRegExp(baseName);
    const pattern = new RegExp(`^${escaped}\\.f\\d+\\.[a-z0-9]+$|^${escaped}\\.temp\\..+`, 'i');
    for (const file of files) {
        if (pattern.test(file)) {
            try { fs.unlinkSync(path.join(dirPath, file)); } catch {}
        }
    }
}

function cleanupPartialFiles(destPath) {
    try {
        if (!destPath) return;
        const parsed = path.parse(destPath);
        if (fs.existsSync(destPath)) {
            try { fs.unlinkSync(destPath); } catch {}
        }
        const part = `${destPath}.part`;
        if (fs.existsSync(part)) {
            try { fs.unlinkSync(part); } catch {}
        }
        cleanupResidualFiles(parsed.name, parsed.dir);
    } catch {}
}

/**
 * Targeted cleanup for a single cancelled/failed download. Only touches files
 * that belong to this download's base name — never other downloads' files.
 */
function cleanupDownloadArtifacts({ downloadDir, destPath, baseName, includeFinal = true } = {}) {
    const dir = downloadDir || (destPath ? path.dirname(destPath) : '');
    if (!dir || !fs.existsSync(dir)) return;

    const targets = new Set();
    if (destPath) {
        targets.add(destPath);
        targets.add(`${destPath}.part`);
        targets.add(`${destPath}.aria2`);
    }
    if (baseName) {
        const names = [
            `${baseName}.aria2v`,
            `${baseName}.aria2a`,
            `${baseName}.aria2s`,
            `${baseName}.aria2v.aria2`,
            `${baseName}.aria2a.aria2`,
            `${baseName}.aria2s.aria2`,
            `${baseName}.part`,
            `${baseName}.ytdl`
        ];
        if (includeFinal) names.push(`${baseName}.mp4`, `${baseName}.mp3`, `${baseName}.3gp`);
        names.forEach((name) => targets.add(path.join(dir, name)));
    }

    for (const filePath of targets) {
        try {
            if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        } catch {}
    }
    if (baseName) cleanupResidualFiles(baseName, dir);
}

module.exports = { cleanupResidualFiles, cleanupPartialFiles, cleanupDownloadArtifacts };
