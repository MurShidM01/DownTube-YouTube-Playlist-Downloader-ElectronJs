const { dialog } = require('electron');
const { broadcast } = require('../utils/broadcast');
const { getSplashWindow } = require('../state');
const {
    checkDependencies,
    downloadMissingDependencies,
    findExecutable,
    getDependencyPaths,
    getDependencyManager
} = require('./dependencyService');
const { ensureAria2c, startDaemon } = require('./aria2cService');
const ErrorHandler = require('./errorHandler');

async function checkInternetConnection() {
    return ErrorHandler.checkInternetConnection();
}

function sendSplashStatus(message) {
    const splashWindow = getSplashWindow();
    if (splashWindow && !splashWindow.isDestroyed()) {
        splashWindow.webContents.send('splash-status', message);
    }
}

function attachAvailability(status) {
    const ytdlpPath = findExecutable(process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
    const ffmpegPath = findExecutable(process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
    return {
        ...status,
        ytdlpAvailable: !!ytdlpPath,
        ffmpegAvailable: !!ffmpegPath
    };
}

async function initializeDependencies() {
    let depStatus = { allAvailable: false, offline: false };
    try {
        console.log('[Startup] Checking dependencies...');
        sendSplashStatus('Checking dependencies...');

        depStatus = checkDependencies() || depStatus;
        const depPaths = getDependencyPaths();
        const splashWindow = getSplashWindow();
        if (splashWindow && !splashWindow.isDestroyed() && depPaths?.binPath) {
            splashWindow.webContents.send('deps-path', depPaths.binPath);
        }

        const hasInternet = await checkInternetConnection();
        depStatus.offline = !hasInternet;
        if (!hasInternet) {
            console.log('[Startup] No internet connection detected');
            if (splashWindow && !splashWindow.isDestroyed()) {
                splashWindow.webContents.send('no-internet');
            }
        }

        if (!depStatus.allAvailable) {
            if (!hasInternet) {
                return attachAvailability(depStatus);
            }

            console.log('[Startup] Internet connected, downloading dependencies...');
            const progressCallback = (progress) => {
                broadcast('dependency-download-progress', progress);
            };

            if (depPaths?.binPath) {
                sendSplashStatus('Setting up fast downloader...');
                const dm = getDependencyManager();
                if (dm) {
                    await ensureAria2c({
                        binPath: depPaths.binPath,
                        downloadFn: (url, dest, name, prog) => dm.downloadFileViaNode(url, dest, name, prog),
                        onProgress: progressCallback
                    }).catch((err) => console.warn('[Startup] aria2c bootstrap skipped:', err.message));
                }
                await startDaemon(depPaths.binPath).catch((err) =>
                    console.warn('[Startup] aria2c RPC daemon unavailable:', err.message)
                );
            }

            await downloadMissingDependencies(progressCallback);
            console.log('[Startup] All dependencies downloaded successfully');
            broadcast('dependency-download-complete', { success: true });
            await new Promise((resolve) => setTimeout(resolve, 1000));
            depStatus = { ...(checkDependencies() || depStatus), offline: false };
        } else {
            console.log('[Startup] All dependencies are available');
            sendSplashStatus('Loading application...');
        }

        depStatus = attachAvailability(depStatus);
        console.log('[Startup] yt-dlp available:', depStatus.ytdlpAvailable);
        console.log('[Startup] ffmpeg available:', depStatus.ffmpegAvailable);

        if (!depStatus.ytdlpAvailable || !depStatus.ffmpegAvailable) {
            console.error('[Startup] ERROR: Failed to locate required dependencies!');
            if (depStatus.allAvailable && !depStatus.ffmpegAvailable) {
                dialog.showErrorBox(
                    'Missing FFmpeg',
                    'FFmpeg is required for audio conversion. Please check your internet connection and try again.'
                );
            }
        }
        return depStatus;
    } catch (error) {
        console.error('[Startup] Error setting up dependencies:', error);
        dialog.showErrorBox(
            'Dependency Error',
            `Failed to setup required dependencies: ${error.message}\n\nPlease check your internet connection and try again.`
        );
        return attachAvailability(depStatus);
    }
}

module.exports = {
    initializeDependencies
};
