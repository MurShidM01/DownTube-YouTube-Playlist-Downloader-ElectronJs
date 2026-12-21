const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const { extractFfmpegTar, extractFfmpegZip } = require('./dependencyFfmpegExtract');
const { canWriteDir } = require('./dependencyFsUtils');
const { downloadFileViaNode, downloadFile } = require('./dependencyDownloader');

const MIN_YTDLP_BYTES = 1024 * 1024;
const MIN_FFMPEG_BYTES = 10 * 1024 * 1024;

class DependencyManager {
    constructor() {
        let appDir;
        if (app.isPackaged) {
            const exeDir = path.dirname(app.getPath('exe'));
            const canWriteExeDir = canWriteDir(exeDir);
            appDir = canWriteExeDir ? exeDir : app.getPath('userData');
        } else {
            appDir = app.getPath('userData');
        }
        this.binPath = path.join(appDir, 'bin');

        if (!fs.existsSync(this.binPath)) {
            try {
                fs.mkdirSync(this.binPath, { recursive: true });
                console.log(`[DependencyManager] Created bin directory at: ${this.binPath}`);
            } catch (error) {
                console.error(`[DependencyManager] Failed to create bin directory: ${error.message}`);
                this.binPath = path.join(app.getPath('userData'), 'bin');
                if (!fs.existsSync(this.binPath)) {
                    fs.mkdirSync(this.binPath, { recursive: true });
                }
            }
        }

        const isWin = process.platform === 'win32';
        const isLinux = process.platform === 'linux';
        this.ytdlpPath = path.join(this.binPath, isWin ? 'yt-dlp.exe' : 'yt-dlp');
        this.ffmpegPath = path.join(this.binPath, isWin ? 'ffmpeg.exe' : 'ffmpeg');

        this.ytdlpUrl = isWin
            ? 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe'
            : 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp';

        if (isWin) {
            this.ffmpegUrl = 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip';
        } else if (isLinux) {
            const arch = process.arch === 'arm64' ? 'linuxarm64' : 'linux64';
            this.ffmpegUrl = `https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-${arch}-gpl.tar.xz`;
        } else {
            this.ffmpegUrl = null;
        }

        this.downloadProgress = new Map();
        this.isDownloading = new Map();
    }

    isUsableFile(filePath, minBytes) {
        try {
            return fs.existsSync(filePath) && fs.statSync(filePath).size >= minBytes;
        } catch {
            return false;
        }
    }

    checkDependencies() {
        const ytdlpExists = this.isUsableFile(this.ytdlpPath, MIN_YTDLP_BYTES);
        const ffmpegExists = this.isUsableFile(this.ffmpegPath, MIN_FFMPEG_BYTES);

        console.log('[DependencyManager] Checking dependencies:');
        console.log(`  yt-dlp: ${ytdlpExists ? 'Found' : 'Missing'} at ${this.ytdlpPath}`);
        console.log(`  ffmpeg: ${ffmpegExists ? 'Found' : 'Missing'} at ${this.ffmpegPath}`);

        return {
            ytdlp: ytdlpExists,
            ffmpeg: ffmpegExists,
            allAvailable: ytdlpExists && ffmpegExists,
            ytdlpPath: this.ytdlpPath,
            ffmpegPath: this.ffmpegPath
        };
    }

    async downloadFileViaNode(url, destPath, name, onProgress) {
        return downloadFileViaNode(this, url, destPath, name, onProgress);
    }

    async downloadFile(url, destPath, name, onProgress) {
        return downloadFile(this, url, destPath, name, onProgress);
    }

    async downloadYtDlp(onProgress) {
        return this.downloadFile(this.ytdlpUrl, this.ytdlpPath, 'yt-dlp', onProgress);
    }

    async downloadFfmpeg(onProgress) {
        if (!this.ffmpegUrl) {
            throw new Error('Unsupported platform for ffmpeg auto-download.');
        }
        if (process.platform === 'linux' && /\.tar\.xz$/i.test(this.ffmpegUrl)) {
            return this.downloadAndExtractFfmpegTar(onProgress);
        }
        if (process.platform === 'win32' && /\.zip$/i.test(this.ffmpegUrl)) {
            return this.downloadAndExtractFfmpegZip(onProgress);
        }
        return this.downloadFile(this.ffmpegUrl, this.ffmpegPath, 'ffmpeg', onProgress);
    }

    async downloadMissingDependencies(onProgress) {
        const status = this.checkDependencies();
        const downloads = [];

        if (!status.ytdlp) {
            console.log('[DependencyManager] yt-dlp is missing, will download...');
            downloads.push(this.downloadYtDlp(onProgress));
        }
        if (!status.ffmpeg) {
            console.log('[DependencyManager] ffmpeg is missing, will download...');
            downloads.push(this.downloadFfmpeg(onProgress));
        }

        if (downloads.length === 0) {
            console.log('[DependencyManager] All dependencies are already present');
            return { success: true, downloaded: [] };
        }

        try {
            const results = await Promise.all(downloads);
            console.log('[DependencyManager] All missing dependencies downloaded successfully');
            return { success: true, downloaded: results };
        } catch (error) {
            console.error('[DependencyManager] Failed to download dependencies:', error);
            throw error;
        }
    }

    getYtDlpPath() {
        return this.isUsableFile(this.ytdlpPath, MIN_YTDLP_BYTES) ? this.ytdlpPath : null;
    }

    getFfmpegPath() {
        return this.isUsableFile(this.ffmpegPath, MIN_FFMPEG_BYTES) ? this.ffmpegPath : null;
    }

    getBinPath() {
        return this.binPath;
    }

    async downloadAndExtractFfmpegTar(onProgress) {
        const archivePath = path.join(this.binPath, 'ffmpeg.tar.xz');
        const extractDir = path.join(this.binPath, 'ffmpeg-extract');

        await this.downloadFile(this.ffmpegUrl, archivePath, 'ffmpeg', onProgress);
        try {
            await extractFfmpegTar({ archivePath, extractDir, ffmpegPath: this.ffmpegPath });
        } finally {
            try { fs.rmSync(extractDir, { recursive: true, force: true }); } catch {}
            try { fs.unlinkSync(archivePath); } catch {}
        }
        return this.ffmpegPath;
    }

    async downloadAndExtractFfmpegZip(onProgress) {
        const archivePath = path.join(this.binPath, 'ffmpeg.zip');
        const extractDir = path.join(this.binPath, 'ffmpeg-extract');

        await this.downloadFile(this.ffmpegUrl, archivePath, 'ffmpeg', onProgress);
        try {
            await extractFfmpegZip({
                archivePath,
                extractDir,
                ffmpegPath: this.ffmpegPath,
                binaryName: 'ffmpeg.exe'
            });
        } finally {
            try { fs.rmSync(extractDir, { recursive: true, force: true }); } catch {}
            try { fs.unlinkSync(archivePath); } catch {}
        }
        return this.ffmpegPath;
    }

    getProgress(name) {
        return this.downloadProgress.get(name) || 0;
    }

    isDownloadInProgress(name) {
        return this.isDownloading.get(name) || false;
    }
}

module.exports = DependencyManager;
