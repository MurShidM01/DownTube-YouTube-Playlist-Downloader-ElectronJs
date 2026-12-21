# DownTube Installation Guide

This guide covers building, installing, and uninstalling **DownTube** on Windows and Linux.

## Building the Installers

```bash
# Install dependencies
npm install

# Build renderer + platform installers into release/
npm run build
```

- On **Windows**, the build produces the NSIS installer (`DownTube-Setup-<version>-x64.exe`).
- On **Linux**, the build produces an AppImage and a `.deb` package in `release/`.

## Windows Installation

### Default Installation Path

```
C:\Users\{username}\AppData\Local\Programs\DownTube
```

### Installation Type
- **Per-user installation** (not system-wide)
- No administrator privileges required
- Installs only for the current user
- The installation directory can be changed during setup

### Installed Application Structure

```
C:\Users\{username}\AppData\Local\Programs\DownTube\
├── DownTube.exe              (Main application)
├── resources\
│   └── app.asar              (Application code)
├── bin\                      (Created on first run when the install directory is writable)
│   ├── yt-dlp.exe            (Auto-downloaded)
│   ├── ffmpeg.exe            (Auto-downloaded)
│   └── aria2c.exe            (Auto-downloaded)
├── locales\
├── chrome_100_percent.pak
├── chrome_200_percent.pak
└── ... (other Electron runtime files)
```

## Linux Installation

Download the AppImage or `.deb` package from the Releases page.

```bash
# AppImage (portable)
chmod +x DownTube-*.AppImage
./DownTube-*.AppImage

# Debian / Ubuntu package
sudo apt install ./DownTube-*.deb
```

- `yt-dlp` and `FFmpeg` are downloaded automatically on first launch.
- DownTube uses the system `aria2c` when it is installed (for example via your distribution's package manager); otherwise downloads use the yt-dlp engine.

## Dependency Management

On first launch, DownTube checks for `yt-dlp`, `FFmpeg`, and `aria2c` (Windows) in the application `bin` folder.

If they are missing, DownTube downloads them from their official GitHub releases:

- **yt-dlp:** https://github.com/yt-dlp/yt-dlp/releases/latest
- **FFmpeg:** https://github.com/BtbN/FFmpeg-Builds/releases (Windows ZIP or Linux tar.xz)
- **aria2c (Windows):** https://github.com/aria2/aria2/releases

### Storage Location

- **Windows installed app:** `{InstallDir}\bin\` (falls back to `%APPDATA%\DownTube\bin\` when the install directory is not writable)
- **Windows development:** `%APPDATA%\DownTube-Dev\bin\`
- **Linux installed app:** `bin/` next to the executable when writable, otherwise `~/.config/DownTube/bin/`
- **Linux development:** `~/.config/DownTube-Dev/bin/`

All tools are stored locally on your machine.

## Installer Features (Windows)

- Custom installation directory selection
- Desktop shortcut creation
- Start Menu shortcut creation
- Option to run the application after installation
- `downtube://` protocol registration
- Clean uninstall that removes application data

### Installer File Name Format

```
DownTube-Setup-<version>-x64.exe
```

## Uninstallation

### Windows
1. Application files are removed from `%LOCALAPPDATA%\Programs\DownTube`.
2. Application data (settings, history) is removed from `%APPDATA%\DownTube`.
3. Desktop and Start Menu shortcuts are removed.

### Linux
- **AppImage:** delete the AppImage file.
- **Debian package:** run `sudo apt remove downtube`.
- Remove the user data folder `~/.config/DownTube` if you also want to clear settings and history.

## User Data

Application settings, history, pending downloads, and update-check data are stored in the Electron user data directory.

**Windows**
```
C:\Users\{username}\AppData\Roaming\DownTube\
├── settings.json
├── history.json
├── pending-downloads.json
└── last-update-check.json
```

**Linux**
```
~/.config/DownTube/
├── settings.json
├── history.json
├── pending-downloads.json
└── last-update-check.json
```

Development builds use a separate profile so they never collide with an installed copy:

- **Windows:** `%APPDATA%\DownTube-Dev\`
- **Linux:** `~/.config/DownTube-Dev/`

## Development vs Production

### Development Mode

```bash
npm run dev   # Vite dev server + Electron
npm start     # Electron against built dist/renderer
```

Development builds use the `DownTube-Dev` profile and store tools in its `bin/` folder.

### Production (Installed)

Installed builds use the `DownTube` profile and store tools in the application `bin/` folder when writable.

## Permissions

- Installation under `%LOCALAPPDATA%` on Windows does not require administrator rights.
- Downloads to the `bin` folder work without elevation.
- On Linux, tools are stored in the user data directory when the installation directory is not writable.

The application writes to:

- The application `bin` directory (or the user data `bin` directory as a fallback)
- The user data directory
- User-selected download folders

## Troubleshooting

### Dependencies Not Downloading
1. Check your internet connection.
2. Retry from the splash screen.
3. On Windows, you can manually download `yt-dlp.exe`, `ffmpeg.exe`, and `aria2c.exe` and place them in `{InstallDir}\bin\`.
4. On Linux, you can place `yt-dlp` and `ffmpeg` in `~/.config/DownTube/bin/` and make them executable (`chmod +x`).

### Permission Denied Error
- Ensure the installation directory is writable.
- Check that antivirus software is not blocking the downloaded tools.
- On Linux, check ownership and permissions of the output directory.

### App Won't Start
1. Verify that `yt-dlp` and `ffmpeg` exist in the `bin` folder (and `aria2c.exe` on Windows).
2. Verify they are not quarantined by antivirus software.
3. Reinstall the application.

## Updates

### Update Check
- Checks GitHub Releases on startup.
- Notifies you in-app when a newer version is available.
- Manual download and installation are required.

### Manual Update
1. Download the latest installer or package.
2. Install it over the existing version.
3. Settings and data are preserved.

## Build Configuration

Key packaging settings are defined in `package.json` and `electron-builder.config.cjs`:

```json
{
  "build": {
    "appId": "com.ali.downtube",
    "productName": "DownTube",
    "nsis": {
      "perMachine": false,
      "allowElevation": false,
      "deleteAppDataOnUninstall": true
    }
  }
}
```

---

**Author:** Ali Khan Jalbani  
**License:** ISC
