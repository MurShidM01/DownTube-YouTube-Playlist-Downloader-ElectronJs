/**
 * downloadStore — persists pending (in-progress) downloads to disk so they can
 * be resumed after the app is closed and reopened.
 *
 * Only the metadata needed to re-issue a download is stored (URL, format,
 * quality, output dir, title). Partial files are left on disk by the engines
 * (aria2c `.aria2tmp` / yt-dlp `-c` continuation) and picked back up on resume.
 */

const fs = require('fs');
const path = require('path');
const { app } = require('electron');

function filePath() {
    return path.join(app.getPath('userData'), 'pending-downloads.json');
}

function readAll() {
    try {
        const raw = fs.readFileSync(filePath(), 'utf-8');
        const parsed = JSON.parse(raw || '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function writeAll(list) {
    try {
        fs.mkdirSync(path.dirname(filePath()), { recursive: true });
        fs.writeFileSync(filePath(), JSON.stringify(list, null, 2));
    } catch {}
}

function itemKey(item) {
    return `${item.url}|${item.downloadDir}|${item.format}|${item.quality || 'Auto'}`;
}

/** Add a pending download to the store (idempotent per URL/dir/format/quality). */
function add(item) {
    const list = readAll();
    if (!list.some((i) => itemKey(i) === itemKey(item))) {
        list.push({
            url: item.url,
            format: item.format || 'mp4',
            quality: item.quality || undefined,
            abrKbps: item.abrKbps || undefined,
            downloadDir: item.downloadDir,
            title: item.title || '',
            addedAt: Date.now()
        });
        writeAll(list);
    }
}

/** Remove a pending download from the store once it completes/errors/cancels. */
function remove(item) {
    const list = readAll().filter((i) => itemKey(i) !== itemKey(item));
    writeAll(list);
}

function getAll() {
    return readAll();
}

module.exports = { add, remove, getAll };
