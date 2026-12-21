const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { findExecutable } = require('../dependencyService');

// Classic 3GP profile for keypad / feature phones:
// QCIF 176x144 H.263 video + AMR-NB 8 kHz mono audio.
const WIDTH = 176;
const HEIGHT = 144;
const CONVERT_TIMEOUT_MS = 10 * 60 * 1000;

function convertTo3gp({ inputPath, outputPath }) {
    return new Promise((resolve, reject) => {
        const ffmpegPath = findExecutable(process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
        if (!ffmpegPath) {
            reject(new Error('FFmpeg is not available for 3GP conversion.'));
            return;
        }

        try { fs.mkdirSync(path.dirname(outputPath), { recursive: true }); } catch {}

        const filter = `scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=decrease,pad=${WIDTH}:${HEIGHT}:(ow-iw)/2:(oh-ih)/2:black`;
        const args = [
            '-y', '-nostdin',
            '-i', inputPath,
            '-vf', filter,
            '-pix_fmt', 'yuv420p',
            '-c:v', 'h263', '-r', '15', '-b:v', '120k',
            '-c:a', 'libopencore_amrnb', '-ar', '8000', '-ac', '1', '-b:a', '12.2k',
            '-movflags', '+faststart',
            outputPath
        ];

        let proc;
        try {
            proc = spawn(ffmpegPath, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
        } catch (error) {
            reject(new Error(`Failed to start ffmpeg: ${error.message}`));
            return;
        }

        let stderrText = '';
        let settled = false;

        const cleanupPartial = () => {
            try { if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath); } catch {}
        };

        const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            try { proc.kill(); } catch {}
            cleanupPartial();
            reject(new Error('3GP conversion timed out'));
        }, CONVERT_TIMEOUT_MS);

        proc.stderr.on('data', (data) => {
            stderrText += data?.toString?.() || '';
        });

        proc.on('close', (code) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (code !== 0) {
                cleanupPartial();
                const tail = stderrText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(-2).join(' ');
                reject(new Error(`3GP conversion failed (${code}): ${tail || 'ffmpeg error'}`));
                return;
            }
            resolve(outputPath);
        });

        proc.on('error', (err) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            cleanupPartial();
            reject(new Error(`Failed to start ffmpeg: ${err.message}`));
        });
    });
}

module.exports = { convertTo3gp };
