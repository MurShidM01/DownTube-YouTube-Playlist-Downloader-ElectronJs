const fs = require('fs');
const { spawn } = require('child_process');
const { findFileRecursive } = require('./dependencyFsUtils');

function installBinary(sourcePath, destPath) {
    try {
        if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
        fs.copyFileSync(sourcePath, destPath);
        if (process.platform !== 'win32') fs.chmodSync(destPath, 0o755);
    } catch (error) {
        throw new Error(`Failed to install ffmpeg binary: ${error.message}`);
    }
}

async function extractFfmpegTar({ archivePath, extractDir, ffmpegPath }) {
    if (!fs.existsSync(extractDir)) {
        fs.mkdirSync(extractDir, { recursive: true });
    }

    await new Promise((resolve, reject) => {
        const tar = spawn('tar', ['-xJf', archivePath, '-C', extractDir], { stdio: 'ignore' });
        tar.on('error', (err) => reject(new Error(`Failed to run tar: ${err.message}`)));
        tar.on('close', (code) => {
            if (code === 0) resolve();
            else reject(new Error(`tar exited with code ${code}`));
        });
    });

    const ffmpegBinary = findFileRecursive(extractDir, 'ffmpeg');
    if (!ffmpegBinary) {
        throw new Error('Failed to locate ffmpeg binary inside the downloaded archive.');
    }
    installBinary(ffmpegBinary, ffmpegPath);
}

async function extractFfmpegZip({ archivePath, extractDir, ffmpegPath, binaryName = 'ffmpeg.exe' }) {
    try {
        const extract = require('extract-zip');
        fs.rmSync(extractDir, { recursive: true, force: true });
        fs.mkdirSync(extractDir, { recursive: true });
        await extract(archivePath, { dir: extractDir, defaultDirMode: 0o755, defaultFileMode: 0o755 });
    } catch (error) {
        throw new Error(`Failed to extract ffmpeg archive: ${error.message}`);
    }

    const ffmpegBinary = findFileRecursive(extractDir, binaryName);
    if (!ffmpegBinary) {
        throw new Error('Failed to locate ffmpeg binary inside the downloaded archive.');
    }
    installBinary(ffmpegBinary, ffmpegPath);
}

module.exports = {
    extractFfmpegTar,
    extractFfmpegZip
};
