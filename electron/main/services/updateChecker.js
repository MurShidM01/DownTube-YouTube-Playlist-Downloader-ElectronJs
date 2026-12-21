const { app, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const https = require('https');
const { URL } = require('url');
const { getMainWindow } = require('../state');
const ErrorHandler = require('./errorHandler');
const { getProxyAgent } = require('./proxyService');

class UpdateChecker {
    static GITHUB_API_URL = 'https://api.github.com/repos/MurShidM01/DownTube-YouTube-Playlist-Downloader-ElectronJs/releases/latest';
    static GITHUB_RELEASE_URL = 'https://github.com/MurShidM01/DownTube-YouTube-Playlist-Downloader-ElectronJs/releases/latest';
    static CHECK_INTERVAL = 24 * 60 * 60 * 1000;
    static lastCheckFile = () => path.join(app.getPath('userData'), 'last-update-check.json');

    static readPreferences() {
        try {
            const file = this.lastCheckFile();
            if (!fs.existsSync(file)) return {};
            const data = JSON.parse(fs.readFileSync(file, 'utf-8'));
            return data && typeof data === 'object' ? data : {};
        } catch {
            return {};
        }
    }

    static writePreferences(data) {
        try {
            fs.mkdirSync(path.dirname(this.lastCheckFile()), { recursive: true });
            fs.writeFileSync(this.lastCheckFile(), JSON.stringify(data, null, 2));
        } catch (error) {
            console.error('Error saving update preferences:', error);
        }
    }

    static async checkForUpdates({ force = false } = {}) {
        try {
            if (!force && !await this.shouldCheckForUpdates()) {
                return null;
            }

            if (!await ErrorHandler.checkInternetConnection()) {
                console.log('No internet connection, skipping update check');
                return null;
            }

            const latestRelease = await this.fetchLatestRelease();
            if (!latestRelease) {
                return null;
            }

            const currentVersion = app.getVersion();
            const latestVersion = String(latestRelease.tag_name || '').replace(/^v/, '');
            if (!latestVersion) return null;

            const prefs = this.readPreferences();
            prefs.lastCheck = Date.now();
            this.writePreferences(prefs);

            if (this.isNewerVersion(currentVersion, latestVersion)) {
                return {
                    currentVersion,
                    latestVersion,
                    releaseNotes: latestRelease.body || 'No release notes available',
                    downloadUrl: latestRelease.html_url,
                    assets: latestRelease.assets || []
                };
            }

            return null;
        } catch (error) {
            console.error('UpdateChecker.checkForUpdates error:', error);
            return null;
        }
    }

    static async shouldCheckForUpdates() {
        try {
            const data = this.readPreferences();
            const lastCheck = data.lastCheck || 0;
            return (Date.now() - lastCheck) >= this.CHECK_INTERVAL;
        } catch (error) {
            console.error('Error checking update interval:', error);
            return true;
        }
    }

    static async saveLastCheck() {
        const data = this.readPreferences();
        data.lastCheck = Date.now();
        this.writePreferences(data);
    }

    static async fetchLatestRelease() {
        return new Promise((resolve, reject) => {
            const url = new URL(this.GITHUB_API_URL);

            const options = {
                hostname: url.hostname,
                port: url.port || 443,
                path: url.pathname + url.search,
                method: 'GET',
                headers: {
                    'User-Agent': 'DownTube-UpdateChecker/1.0',
                    'Accept': 'application/vnd.github.v3+json'
                },
                timeout: 10000
            };
            const proxyAgent = getProxyAgent();
            if (proxyAgent) options.agent = proxyAgent;

            const req = https.request(options, (res) => {
                let data = '';
                res.on('data', (chunk) => { data += chunk; });
                res.on('end', () => {
                    try {
                        if (res.statusCode === 200) {
                            resolve(JSON.parse(data));
                        } else if (res.statusCode === 403) {
                            console.log('GitHub API rate limited, will retry later');
                            resolve(null);
                        } else {
                            console.log(`GitHub API returned status ${res.statusCode}`);
                            resolve(null);
                        }
                    } catch {
                        reject(new Error('Invalid JSON response from GitHub API'));
                    }
                });
            });

            req.on('error', reject);
            req.on('timeout', () => {
                req.destroy();
                reject(new Error('Request timeout'));
            });
            req.end();
        });
    }

    static isNewerVersion(current, latest) {
        try {
            const parse = (v) => String(v).split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
            const currentParts = parse(current);
            const latestParts = parse(latest);
            for (let i = 0; i < Math.max(currentParts.length, latestParts.length); i++) {
                const currentPart = currentParts[i] || 0;
                const latestPart = latestParts[i] || 0;
                if (latestPart > currentPart) return true;
                if (latestPart < currentPart) return false;
            }
            return false;
        } catch (error) {
            console.error('Error comparing versions:', error);
            return false;
        }
    }

    static async showUpdateDialog(updateInfo) {
        const mainWindow = getMainWindow();
        const target = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;

        try {
            const options = {
                type: 'info',
                title: 'New Version Available!',
                message: 'A new version of DownTube is available!',
                detail: `Current Version: ${updateInfo.currentVersion}\nLatest Version: ${updateInfo.latestVersion}\n\n${updateInfo.releaseNotes}`,
                buttons: ['Download Update', 'Remind Me Later', 'Skip This Version'],
                defaultId: 0,
                cancelId: 1,
                checkboxLabel: "Don't show this again for this version",
                checkboxChecked: false
            };
            const result = target
                ? await dialog.showMessageBox(target, options)
                : await dialog.showMessageBox(options);

            if (result.response === 0) {
                await shell.openExternal(updateInfo.downloadUrl).catch(() => {});
            } else if (result.response === 2) {
                await this.markVersionAsSkipped(updateInfo.latestVersion);
            }

            if (result.checkboxChecked) {
                await this.dontShowAgainForVersion(updateInfo.latestVersion);
            }
        } catch (error) {
            console.error('Error showing update dialog:', error);
        }
    }

    static async markVersionAsSkipped(version) {
        const data = this.readPreferences();
        data.skippedVersions = Array.isArray(data.skippedVersions) ? data.skippedVersions : [];
        if (!data.skippedVersions.includes(version)) data.skippedVersions.push(version);
        this.writePreferences(data);
    }

    static async dontShowAgainForVersion(version) {
        const data = this.readPreferences();
        data.dontShowAgain = Array.isArray(data.dontShowAgain) ? data.dontShowAgain : [];
        if (!data.dontShowAgain.includes(version)) data.dontShowAgain.push(version);
        this.writePreferences(data);
    }

    static async shouldShowUpdate(updateInfo) {
        try {
            const data = this.readPreferences();
            if (Array.isArray(data.dontShowAgain) && data.dontShowAgain.includes(updateInfo.latestVersion)) {
                return false;
            }
            if (Array.isArray(data.skippedVersions) && data.skippedVersions.includes(updateInfo.latestVersion)) {
                return false;
            }
            return true;
        } catch (error) {
            console.error('Error checking if update should be shown:', error);
            return true;
        }
    }
}

module.exports = UpdateChecker;
