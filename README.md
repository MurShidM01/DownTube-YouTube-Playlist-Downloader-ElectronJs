<div align="center">

# DownTube

### YouTube Video & Playlist Downloader for Windows and Linux

[![Latest Release](https://img.shields.io/github/v/release/MurShidM01/DownTube-YouTube-Playlist-Downloader-ElectronJs?style=for-the-badge&label=Latest%20Release)](https://github.com/MurShidM01/DownTube-YouTube-Playlist-Downloader-ElectronJs/releases)
[![Release Build](https://img.shields.io/github/actions/workflow/status/MurShidM01/DownTube-YouTube-Playlist-Downloader-ElectronJs/release.yml?style=for-the-badge&label=Release%20Build)](https://github.com/MurShidM01/DownTube-YouTube-Playlist-Downloader-ElectronJs/actions/workflows/release.yml)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20Linux-0f172a?style=for-the-badge&logo=linux&logoColor=white)](#supported-platforms)
[![License](https://img.shields.io/github/license/MurShidM01/DownTube-YouTube-Playlist-Downloader-ElectronJs?style=for-the-badge)](LICENSE)

**DownTube** is a free, open-source desktop application for downloading **YouTube videos and playlists** as **MP4**, **MP3**, or **3GP** on **Windows and Linux**. It combines **aria2c** and **yt-dlp** with **FFmpeg** to deliver fast, resumable downloads, real format discovery, playlist batch downloading, and an in-app video-to-audio converter.

[Download Latest Release](https://github.com/MurShidM01/DownTube-YouTube-Playlist-Downloader-ElectronJs/releases) · [Installation Guide](INSTALLATION.md) · [Report an Issue](https://github.com/MurShidM01/DownTube-YouTube-Playlist-Downloader-ElectronJs/issues)

</div>

---

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Supported Platforms](#supported-platforms)
- [Supported Formats & Quality](#supported-formats--quality)
- [Download & Installation](#download--installation)
- [How to Download YouTube Videos and Playlists](#how-to-download-youtube-videos-and-playlists)
- [YouTube Cookies & Sign-In](#youtube-cookies--sign-in)
- [Proxy & Network Settings](#proxy--network-settings)
- [Video to Audio Converter](#video-to-audio-converter)
- [Settings & Customization](#settings--customization)
- [Architecture & Tech Stack](#architecture--tech-stack)
- [Build From Source](#build-from-source)
- [Release Process (GitHub Actions)](#release-process-github-actions)
- [Troubleshooting & FAQ](#troubleshooting--faq)
- [Contributing](#contributing)
- [License & Legal](#license--legal)
- [Acknowledgments](#acknowledgments)

---

## Overview

DownTube is a desktop YouTube downloader built with Electron, React, and Tailwind CSS. It gives you a clean, modern interface for:

- Downloading single YouTube videos or entire playlists.
- Choosing real video resolutions and audio bitrates discovered from the video itself.
- Extracting audio as MP3 with standard bitrates (128 kbps default).
- Converting videos to 3GP (176×144 H.263 + AMR-NB audio) for keypad and feature phones.
- Pausing, resuming, and cancelling downloads with automatic pause/resume when the network drops.
- Downloading videos that require cookies or sign-in, using a cookies file or cookies read directly from a supported browser.
- Converting local video files to MP3, M4A, or WAV without downloading them again.

---

## Features

### YouTube Video Downloads
- **Multiple output formats:** MP4 (video + audio), MP3 (audio only), and 3GP (keypad / feature phones).
- **Real format discovery:** Resolutions and audio bitrates are probed from the actual video, not a fixed list.
- **Quality selection:** Pick a specific resolution or bitrate, or let **Auto** choose the best available format.
- **Batch downloads:** Download multiple videos with a configurable concurrency limit.

### YouTube Playlist Downloads
- **Full playlist analysis:** Preview playlist title, channel, and video count before downloading.
- **Infinite scroll:** Videos load in batches as you scroll through large playlists.
- **Select all / select subset:** Select the entire playlist or only the videos you want.
- **Batch download selected:** Queue all selected videos in one action.

### Resilient Dual-Engine Downloading
- **aria2c RPC engine:** Native pause, resume, cancel, and multi-connection downloads on Windows; used when aria2c is available on Linux.
- **yt-dlp fallback engine:** Automatically takes over if aria2c cannot handle a stream (for example HLS streams) or is unavailable.
- **Pause, resume, and cancel:** Works with both engines; yt-dlp downloads resume with `--continue` on Windows.
- **Network monitoring:** Checks connectivity periodically and auto-pauses active downloads when the connection is lost, then resumes auto-paused downloads when it returns.
- **Session recovery:** Pending downloads are restored as paused items after restarting the app.
- **Concurrency control:** Queue 1–10 simultaneous downloads from Settings.

### 3GP Output for Keypad Phones
- Converts video to **QCIF 176×144 H.263** at 15 fps with **AMR-NB 8 kHz mono** audio.
- Output is saved in its own `DownTube-3GP` folder so feature-phone files stay separate from regular videos.

### Video to Audio Converter
- Convert local video files to **MP3**, **M4A (AAC)**, or **WAV**.
- MP3 bitrates from 64 to 320 kbps, with **128 kbps** as the default.
- Live conversion progress and recent conversion history.

### YouTube Authentication & Network Support
- **Cookies file:** Use a Netscape `cookies.txt` file or a JSON cookie export (converted automatically).
- **Cookies from browser:** Read cookies directly from Chrome, Edge, Firefox, Brave, Opera, Chromium, or Vivaldi.
- **Bot-check fallback:** If YouTube asks to confirm you are not a bot, DownTube retries with an alternate player client before asking for cookies.
- **Proxy support:** HTTP, HTTPS, and SOCKS5 proxies with optional authentication, a built-in proxy test, and reconnect action.

### Desktop Experience
- **Modern UI:** Flat, responsive interface with light and dark themes and selectable fonts.
- **Frameless window:** Rounded, theme-aware desktop window with a custom title bar.
- **Splash screen:** Shows dependency download progress on first launch with a minimize button.
- **Multi-window:** Launching the app again opens an additional window.
- **Download history:** Recent downloads with thumbnails and quick access to files.
- **Update checks:** Checks GitHub Releases for newer versions and notifies you in-app.
- **Deep links:** Supports `downtube://` links to open the app with a YouTube URL and optional format.

---

## Supported Platforms

| Platform | Architecture | Package | Status |
|:---|:---|:---|:---|
| **Windows 10 / 11** | x64 | NSIS installer (`.exe`) | Supported |
| **Linux** | x64 | AppImage, Debian package (`.deb`) | Supported |
| **macOS** | — | — | Not currently supported |

**Platform notes**
- On **Windows**, DownTube automatically downloads and validates `yt-dlp`, `FFmpeg`, and `aria2c` on first launch.
- On **Linux**, DownTube automatically downloads `yt-dlp` and `FFmpeg`; it uses the system `aria2c` when installed and otherwise runs downloads through the yt-dlp engine.
- **macOS** is not supported: the current build configuration and dependency bootstrap target Windows and Linux only.

### System Requirements
- **OS:** Windows 10 or later (64-bit) or a modern 64-bit Linux desktop distribution.
- **Network:** Internet access on first launch to download the required tools (`yt-dlp`, `FFmpeg`, and `aria2c` on Windows).
- **Storage:** Free disk space for the downloaded media and bundled tools.

---

## Supported Formats & Quality

| Format | Type | Details | Output Folder |
|:---|:---|:---|:---|
| **MP4** | Video + audio | Resolution chosen from the real formats offered by the video (up to the maximum available, e.g. 4K when provided) | `DownTube-Videos` |
| **MP3** | Audio only | Standard MP3 bitrates from 32 to 320 kbps; default is **128 kbps** | `DownTube-Audios` |
| **3GP** | Video + audio | Converted to 176×144 H.263 video at 15 fps + AMR-NB 8 kHz mono audio | `DownTube-3GP` |

Output folders are created inside your configured output directory. The default output directory is `Downloads/DownTube` in your home folder.

---

## Download & Installation

### Windows
1. Open the [Releases](https://github.com/MurShidM01/DownTube-YouTube-Playlist-Downloader-ElectronJs/releases) page and download the latest Windows installer (`DownTube-Setup-*-x64.exe`).
2. Run the installer and choose an installation directory.
3. Launch **DownTube** from the desktop shortcut or Start Menu.
4. On first launch, the splash screen downloads and verifies the required tools automatically.

### Linux
1. Open the [Releases](https://github.com/MurShidM01/DownTube-YouTube-Playlist-Downloader-ElectronJs/releases) page and download either the **AppImage** or the **`.deb`** package.
2. Run the AppImage:
   ```bash
   chmod +x DownTube-*.AppImage
   ./DownTube-*.AppImage
   ```
   Or install the Debian package:
   ```bash
   sudo apt install ./DownTube-*.deb
   ```
3. Launch **DownTube** and let the first-run setup download `yt-dlp` and `FFmpeg`.
4. Optionally install `aria2c` through your distribution's package manager to enable the aria2c download engine.

For more details, see [INSTALLATION.md](INSTALLATION.md).

---

## How to Download YouTube Videos and Playlists

1. **Paste a URL** — Paste a YouTube video or playlist link into the input field, or use the clipboard paste button.
2. **Fetch information** — Press **Enter** or click **Fetch**. DownTube shows the video or playlist preview.
3. **Open download options** — Click **Download Video** for a single video, or select videos in a playlist and click **Download Selected**.
4. **Choose a format and quality** — Pick **MP4**, **MP3**, or **3GP** and select a quality from the list discovered for that video.
5. **Start the download** — Click **Start Download**. Progress, speed, size, and ETA appear on the **Downloads** page.
6. **Control downloads** — Pause, resume, cancel individual downloads, or use **Pause All** / **Start All**.

### Deep Links
DownTube registers the `downtube://` protocol:

```
downtube://download?url=<youtube-url>&format=mp4&autoStart=true
```

Supported `format` values: `mp4`, `mp3`, `3gp`.

---

## YouTube Cookies & Sign-In

Some videos require a signed-in YouTube session (age-restricted, private, members-only, or bot-protected videos).

1. Open **Settings → YouTube cookies**.
2. Choose one or both options:
   - **Cookies file:** Select a `cookies.txt` (Netscape format) or a JSON cookie export.
   - **Cookies from a browser:** Pick Chrome, Edge, Firefox, Brave, Opera, Chromium, or Vivaldi after signing in to YouTube in that browser.
3. Save settings and retry the download.

If YouTube responds with a sign-in or bot check, DownTube first retries with an alternate player client. If the video still requires authentication, the app shows a clear message with a shortcut to open Settings.

---

## Proxy & Network Settings

- **Proxy types:** HTTP, HTTPS, and SOCKS5.
- **Authentication:** Optional username and password.
- **Test Proxy:** Checks connectivity through the configured proxy against multiple endpoints.
- **Reconnect:** Re-runs the connectivity check through the current proxy.
- **Connectivity monitor:** Periodically checks the connection and auto-pauses active downloads when offline, then resumes auto-paused downloads when the connection is restored.

---

## Video to Audio Converter

The **Converter** page extracts audio from local video files:

- **Formats:** MP3 (default), M4A (AAC), WAV.
- **Bitrates:** 64, 96, 128, 160, 192, 256, 320 kbps (MP3 default is 128 kbps; WAV is uncompressed).
- **Multiple files:** Add one or more video files and convert them in sequence.
- **Progress tracking:** Active conversions and recent results are shown in the app.

---

## Settings & Customization

| Setting | Options |
|:---|:---|
| **Theme** | Light, Dark |
| **Font** | Ubuntu, Poppins, Inter, Geist Mono, System |
| **Output directory** | Any writable folder (default `Downloads/DownTube`) |
| **Concurrency** | 1–10 simultaneous downloads (default 3) |
| **YouTube cookies** | Cookies file and/or browser cookies source |
| **Proxy** | HTTP / HTTPS / SOCKS5 with optional authentication |
| **Completion behavior** | Show completion dialog, open output folder on completion |
| **Updates** | Check for updates and view release notes |

---

## Architecture & Tech Stack

| Layer | Technology | Purpose |
|:---|:---|:---|
| **Desktop shell** | Electron | Cross-platform desktop runtime, windows, IPC, deep links |
| **Renderer UI** | React + Tailwind CSS | Interface, state, and styling |
| **Build tooling** | Vite | Renderer bundling and dev server |
| **Download engines** | yt-dlp + aria2c | Format discovery, stream downloads, fallback engine |
| **Media processing** | FFmpeg | MP4 merging, MP3 extraction, 3GP transcoding |
| **Icons** | Lucide (`react-icons`) | UI iconography |
| **Packaging** | electron-builder | Windows NSIS and Linux AppImage / `.deb` packages |
| **CI/CD** | GitHub Actions | Automated multi-platform builds and GitHub Releases |

### Project Structure

```
electron/
├── main/
│   ├── app.js                  # App lifecycle, windows, protocol, update checks
│   ├── index.js                # Main entry
│   ├── ipc/                    # IPC handlers
│   ├── services/               # Dependencies, downloads, conversion, proxy, cookies
│   └── windows/                # Main and splash windows
├── preload.js                  # Renderer preload bridge
├── preloadSplash.js            # Splash preload bridge
└── renderer/splash.html        # Splash screen
src/
├── app/                        # App shell
├── components/                 # Shared UI components
├── hooks/                      # React hooks
├── pages/                      # Home, Downloads, Converter, Settings
├── services/                   # Renderer API bridge
├── styles/                     # Global styles
└── utils/                      # Utilities
```

### Security & Reliability
- Context isolation enabled with a minimal preload API.
- Content Security Policy applied to the production renderer build.
- Output directory validation with clear permission and disk-space errors.
- Automatic cleanup of partial and temporary files for cancelled or failed downloads.
- Atomic JSON writes for settings and history.

---

## Build From Source

### Prerequisites
- **Node.js** (CI builds use Node.js 22)
- **npm**
- Platform build tools required by electron-builder for your target OS

### Setup

```bash
# Clone the repository
git clone https://github.com/MurShidM01/DownTube-YouTube-Playlist-Downloader-ElectronJs.git
cd DownTube-YouTube-Playlist-Downloader-ElectronJs

# Install dependencies
npm install
```

### Development

```bash
# Start the Vite dev server and Electron with hot reload
npm run dev

# Run Electron against an already-built renderer
npx vite build
npm start
```

### Build Installers

```bash
# Build the renderer and platform installers into release/
npm run build
```

On **Windows** this produces the NSIS installer. On **Linux** this produces the AppImage and `.deb` package.

---

## Release Process (GitHub Actions)

The [Release workflow](.github/workflows/release.yml) automatically builds installers and publishes a GitHub Release for every commit pushed to `main`.

### Automatic Triggers
- **Push to `main`:** Runs on every commit. If `package.json` contains a new version, the workflow creates the matching tag (`v<version>`) and publishes a new release. If the version is unchanged, it refreshes the notes and assets on the existing release for that version.
- **Version tag push:** Pushing a tag that matches `package.json` (for example `vX.Y.Z`) triggers the same build and release flow.
- **Manual run:** Open **Actions → Release → Run workflow**. The tag defaults to `v<version from package.json>`.

### What the Workflow Does
1. Validates that the release tag matches the `package.json` version.
2. Builds the Windows installer on `windows-latest` and Linux AppImage + `.deb` packages on `ubuntu-latest`.
3. Uploads the build artifacts and generates `SHA256SUMS.txt`.
4. Generates release notes with the changes since the previous version, a download table, installation steps, requirements, and links.
5. Creates or updates the GitHub Release for the version tag with all assets.

### Release Safety
- Runs only on the canonical repository; fork runs do not publish releases.
- Uses the default `GITHUB_TOKEN` with read-only permissions for builds and write access only for the release job.
- Uses official GitHub actions with `persist-credentials: false`; no personal tokens or extra secrets are required.
- Publishes only project build artifacts and reuses the existing release for the same version, so duplicate tags or releases are not created.

---

## Troubleshooting & FAQ

### Why does DownTube ask for cookies or sign-in?
YouTube may require a signed-in session for some videos. Add a cookies file or select cookies from a browser in **Settings → YouTube cookies**, then retry. DownTube also retries with an alternate player client automatically before showing the sign-in message.

### Which browsers can DownTube read cookies from?
Chrome, Edge, Firefox, Brave, Opera, Chromium, and Vivaldi.

### What is 3GP and why would I use it?
3GP is a legacy mobile video format supported by keypad and feature phones. DownTube converts downloads to 176×144 H.263 video with AMR-NB audio and saves them in `DownTube-3GP`.

### Why is the default MP3 bitrate 128 kbps?
128 kbps is a widely supported standard MP3 bitrate that balances quality and file size for mobile and keypad devices. You can choose other standard bitrates from 32 to 320 kbps.

### Can I download an entire YouTube playlist?
Yes. Fetch a playlist URL, select the videos you want (or select all), open download options, and start the batch download.

### Does DownTube work offline?
DownTube needs an internet connection to download from YouTube and to fetch its tools on first launch. If you are offline and FFmpeg is already installed, the app opens in offline mode with only the Converter and Settings available. If FFmpeg is missing while offline, the splash screen asks you to reconnect so the required tools can be downloaded.

### Is macOS supported?
No. The current release pipeline and dependency setup support Windows and Linux only.

### Where are my downloads saved?
By default in `Downloads/DownTube`, split into `DownTube-Videos`, `DownTube-Audios`, and `DownTube-3GP`. You can change the output directory in Settings.

### How do I update DownTube?
Download the latest installer or package from the [Releases](https://github.com/MurShidM01/DownTube-YouTube-Playlist-Downloader-ElectronJs/releases) page and install it over the existing version. Settings and history are preserved.

---

## Contributing

Contributions are welcome.

1. Fork the repository.
2. Create a feature branch:
   ```bash
   git checkout -b feature/your-feature
   ```
3. Make your changes and test them locally (`npm run dev`, `npm run build`).
4. Commit with clear messages and open a pull request.

Please report bugs with steps to reproduce and include relevant logs or screenshots where possible.

---

## License & Legal

This project is licensed under the **ISC License**. See [LICENSE](LICENSE) for details.

- Use DownTube responsibly and respect YouTube's Terms of Service.
- Respect copyright and content ownership. Only download content you are allowed to save.

---

## Acknowledgments

| Project | Purpose | License |
|:---|:---|:---|
| [yt-dlp](https://github.com/yt-dlp/yt-dlp) | YouTube download engine | Unlicense |
| [FFmpeg](https://ffmpeg.org/) | Media processing and transcoding | LGPL / GPL |
| [aria2](https://aria2.github.io/) | Download engine | GPL-2.0 |
| [Electron](https://electronjs.org/) | Desktop framework | MIT |
| [React](https://reactjs.org/) | UI library | MIT |
| [Tailwind CSS](https://tailwindcss.com/) | CSS framework | MIT |
| [Vite](https://vitejs.dev/) | Build tooling | MIT |
| [Lucide](https://lucide.dev/) | Icon library | ISC |

---

<div align="center">

### Download DownTube

[Latest Release](https://github.com/MurShidM01/DownTube-YouTube-Playlist-Downloader-ElectronJs/releases) · [Issues](https://github.com/MurShidM01/DownTube-YouTube-Playlist-Downloader-ElectronJs/issues) · [Source Code](https://github.com/MurShidM01/DownTube-YouTube-Playlist-Downloader-ElectronJs)

Made by [MurShidM01](https://github.com/MurShidM01)

</div>
