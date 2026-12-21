const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');

let downloadsHistory = [];

const historyFile = () => path.join(app.getPath('userData'), 'history.json');

async function loadHistory() {
    try {
        const file = historyFile();
        if (fs.existsSync(file)) {
            const data = fs.readFileSync(file, 'utf-8');
            const parsed = JSON.parse(data || '[]');
            downloadsHistory = Array.isArray(parsed) ? parsed : [];
        }
    } catch (error) {
        console.error('loadHistory error:', error);
        downloadsHistory = [];
    }
}

function writeHistoryFile(targetFile, list) {
    const trimmed = list.slice(-500);
    const tempFile = `${targetFile}.tmp`;
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    fs.writeFileSync(tempFile, JSON.stringify(trimmed, null, 2));
    fs.renameSync(tempFile, targetFile);
}

async function saveHistory() {
    try {
        writeHistoryFile(historyFile(), downloadsHistory);
    } catch (error) {
        console.error('saveHistory error:', error);
        try {
            const backupFile = path.join(os.tmpdir(), `downtube-history-backup-${Date.now()}.json`);
            writeHistoryFile(backupFile, downloadsHistory);
        } catch (backupError) {
            console.error('Failed to create backup history file:', backupError);
        }
    }
}

function getHistory() {
    return downloadsHistory;
}

function clearHistory() {
    downloadsHistory = [];
    saveHistory();
}

function addHistoryEntry(entry) {
    downloadsHistory.push(entry);
}

module.exports = {
    loadHistory,
    saveHistory,
    getHistory,
    clearHistory,
    addHistoryEntry
};
