import React, { useEffect, useRef, useState } from 'react';
import { LuDownload, LuYoutube, LuLink, LuFilm, LuClipboard } from 'react-icons/lu';
import { MediaPreviewCard } from '../components/home/MediaPreviewCard.jsx';
import { PlaylistVideoList } from '../components/home/PlaylistVideoList.jsx';
import { DownloadOptions } from '../components/home/DownloadOptions.jsx';
import Modal from '../components/Modal.jsx';
import { downTube } from '../services/downTube.js';
import { isValidYouTubeUrl } from '../utils/youtube.js';

const MP3_BITRATES = [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const DEFAULT_MP3_BITRATE = 128;

function snapMp3Bitrate(kbps) {
  const n = Number(kbps);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_MP3_BITRATE;
  return MP3_BITRATES.reduce(
    (best, rate) => (Math.abs(rate - n) < Math.abs(best - n) ? rate : best),
    DEFAULT_MP3_BITRATE
  );
}

function buildFallbackQualities(format) {
  if (format === 'mp4') return ['Auto', '2160p', '1440p', '1080p', '720p', '480p', '360p', '240p', '144p'];
  if (format === '3gp') return ['Auto'];
  return ['Auto', '320 kbps', '256 kbps', '192 kbps', '160 kbps', '128 kbps', '96 kbps'];
}

function formatDuration(seconds) {
  if (!seconds || Number.isNaN(seconds)) return '—';
  const s = Math.floor(seconds % 60).toString().padStart(2, '0');
  const m = Math.floor((seconds / 60) % 60).toString().padStart(2, '0');
  const h = Math.floor(seconds / 3600);
  return h ? `${h}:${m}:${s}` : `${m}:${s}`;
}

function formatViews(count) {
  if (!count) return '—';
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M views`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K views`;
  return `${count} views`;
}

export default function Home({ notify, onNavigate, incomingLink }) {
  const [url, setUrl] = useState('');
  const [fetchStatus, setFetchStatus] = useState('');
  const [videoInfo, setVideoInfo] = useState(null);
  const [playlistInfo, setPlaylistInfo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [fetchProgress, setFetchProgress] = useState(0);
  const [starting, setStarting] = useState(false);
  const [playlistEntries, setPlaylistEntries] = useState([]);
  const [selectedVideoIds, setSelectedVideoIds] = useState([]);
  const fetchSeq = useRef(0);
  const probeSeq = useRef(0);
  const lastInfoRef = useRef(null);
  const fetchProgressTimer = useRef(null);
  const lastIncoming = useRef(0);

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [modalFormat, setModalFormat] = useState('mp4');
  const [modalQuality, setModalQuality] = useState('Auto');
  const [modalVideoQualities, setModalVideoQualities] = useState(buildFallbackQualities('mp4'));
  const [modalAudioQualities, setModalAudioQualities] = useState(buildFallbackQualities('mp3'));
  const [modalProbing, setModalProbing] = useState(false);
  // 'single' | 'selected' | null
  const [modalAction, setModalAction] = useState(null);

  const isPlaylist = playlistEntries.length > 0;

  // Show the probed list for the active format (fall back to defaults)
  const modalQualities = modalFormat === 'mp4'
    ? modalVideoQualities
    : modalFormat === 'mp3'
    ? modalAudioQualities
    : ['Auto'];
  const modalQualityOptions = modalFormat === '3gp'
    ? [{ value: 'Auto', label: '176×144 · H.263 + AMR' }]
    : modalQualities.map((entry) => ({ value: entry, label: entry }));

  // When the format changes, keep the probed list and just reset the selection
  useEffect(() => {
    setModalQuality('Auto');
  }, [modalFormat]);

  useEffect(() => () => {
    if (fetchProgressTimer.current) clearInterval(fetchProgressTimer.current);
  }, []);

  async function probe(urlToProbe) {
    const seq = ++probeSeq.current;
    try {
      setModalProbing(true);
      const res = await downTube.probeFormats(urlToProbe);
      if (seq !== probeSeq.current) return;
      if (res?.ok) {
        // Store real available MP4 resolutions
        if (res.videoHeights?.length) {
          setModalVideoQualities(['Auto', ...[...res.videoHeights].sort((a, b) => b - a).map((h) => `${h}p`)]);
        }
        // Store real available MP3 bitrates, snapped to standard MP3 rates
        if (res.audioKbps?.length) {
          const snapped = Array.from(new Set(res.audioKbps.map(snapMp3Bitrate))).sort((a, b) => b - a);
          setModalAudioQualities(['Auto', ...snapped.map((k) => `${k} kbps`)]);
        }
      }
    } catch {
      // ignore — keep defaults
    } finally {
      if (seq === probeSeq.current) setModalProbing(false);
    }
  }

  function handlePaste() {
    if (!navigator.clipboard?.readText) return;
    navigator.clipboard.readText()
      .then((text) => {
        if (text && isValidYouTubeUrl(text.trim())) {
          setUrl(text.trim());
          setFetchStatus('');
        } else if (text?.trim()) {
          setFetchStatus("Clipboard doesn't contain a valid YouTube link.");
        }
      })
      .catch(() => setFetchStatus('Could not read clipboard.'));
  }

  async function handleFetch(nextUrl = url, nextFormat = 'mp4') {
    if (!nextUrl) {
      setFetchStatus('Please enter a YouTube URL.');
      return false;
    }
    if (!isValidYouTubeUrl(nextUrl)) {
      setFetchStatus('Invalid YouTube URL.');
      return false;
    }
    if (loading) return false;

    const seq = ++fetchSeq.current;
    setLoading(true);
    setFetchProgress(2);
    setVideoInfo(null);
    setPlaylistInfo(null);
    setPlaylistEntries([]);
    setSelectedVideoIds([]);

    // Simulate a realistic 0–100% progress while the metadata request is
    // in flight (yt-dlp -J gives no granular progress for metadata fetch).
    if (fetchProgressTimer.current) clearInterval(fetchProgressTimer.current);
    fetchProgressTimer.current = setInterval(() => {
      setFetchProgress((prev) => {
        // Ramp slowly at first, then faster — cap at 92% until it actually resolves.
        const step = prev < 50 ? 2 : prev < 80 ? 3 : 1;
        return Math.min(92, prev + step);
      });
    }, 300);

    const finish = () => {
      if (fetchProgressTimer.current) {
        clearInterval(fetchProgressTimer.current);
        fetchProgressTimer.current = null;
      }
      if (fetchSeq.current !== seq) return;
      setFetchProgress(100);
      // brief hold at 100% then reset
      setTimeout(() => { if (fetchSeq.current === seq) setFetchProgress(0); }, 400);
      setLoading(false);
    };

    try {
      const info = await Promise.race([
        downTube.fetchInfo(nextUrl),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 60000))
      ]);
      if (seq !== fetchSeq.current) return false;
      finish();

      if (!info?.ok) {
        lastInfoRef.current = null;
        setFetchStatus(info?.message || 'Could not fetch info');
        return false;
      }

      lastInfoRef.current = info;

      if (info.type === 'playlist') {
        setFetchStatus(`${info.count} videos found${info.title ? `: ${info.title}` : ''}`);
        setPlaylistInfo({ title: info.title, uploader: info.uploader, count: info.count, thumbnail: info.thumbnail });
        setPlaylistEntries(info.entries || []);
        setVideoInfo(null);
      } else {
        setFetchStatus(info.title ? `Single video: ${info.title}` : 'Single video');
        setVideoInfo({
          title: info.title,
          uploader: info.uploader,
          duration: info.duration,
          viewCount: info.viewCount,
          thumbnail: info.thumbnail
        });
        setPlaylistInfo(null);
      }

      return true;
    } catch (error) {
      finish();
      setFetchStatus(error?.message === 'timeout'
        ? 'Fetch timed out after 60 seconds. Please try again.'
        : 'Failed to fetch video information');
      return false;
    } finally {
      if (fetchSeq.current === seq) setLoading(false);
    }
  }

  useEffect(() => {
    if (!incomingLink?.url || incomingLink.receivedAt === lastIncoming.current) return;
    lastIncoming.current = incomingLink.receivedAt;

    const nextFormat = incomingLink.format === 'mp3' ? 'mp3' : incomingLink.format === '3gp' ? '3gp' : 'mp4';
    setUrl(incomingLink.url);
    setFetchStatus('');

    let cancelled = false;

    (async () => {
      const fetched = await handleFetch(incomingLink.url, nextFormat);
      if (cancelled || !incomingLink.autoStart || !fetched) return;
      setModalFormat(nextFormat);
      const info = lastInfoRef.current;
      if (info?.type === 'playlist' && info.entries?.length) {
        const entries = info.entries;
        const allIds = entries.map((e) => e.id);
        setSelectedVideoIds(allIds);
        startDownloads(incomingLink.url, nextFormat, 'Auto', 'selected', {
          entries,
          selectedIds: allIds
        });
      } else {
        startDownloads(incomingLink.url, nextFormat, 'Auto', 'single', {
          title: info?.title || ''
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [incomingLink]);

  function openDownloadModal(action) {
    setModalAction(action);
    setModalFormat('mp4');
    setModalQuality('Auto');
    setShowModal(true);

    // Probe formats in background — captures BOTH MP4 resolutions and MP3 bitrates
    const probeUrl = action === 'single' ? url : (playlistEntries[0]?.url || url);
    if (probeUrl) probe(probeUrl);
  }

  function startDownloads(targetUrl, fmt, quality, action, options = {}) {
    const qualityVal = fmt === 'mp4' ? (quality === 'Auto' ? undefined : quality) : undefined;
    const abrKbps = fmt === 'mp3' ? (quality === 'Auto' ? undefined : parseInt(quality, 10)) : undefined;
    const entries = options.entries || playlistEntries;
    const selectedIds = options.selectedIds || selectedVideoIds;
    const resolvedAction = action || modalAction;

    let jobs;
    if (resolvedAction === 'selected') {
      const selected = entries.filter((e) => selectedIds.includes(e.id));
      if (!selected.length) {
        notify('Select at least one video to download', 'error');
        return;
      }
      jobs = selected.map((entry) => ({
        url: entry.url,
        format: fmt,
        quality: qualityVal,
        abrKbps,
        title: entry.title || ''
      }));
    } else {
      if (!targetUrl) return;
      jobs = [{
        url: targetUrl,
        format: fmt,
        quality: qualityVal,
        abrKbps,
        title: options.title !== undefined ? options.title : (videoInfo?.title || '')
      }];
    }

    setStarting(true);
    setTimeout(() => {
      setStarting(false);
    }, 500);
    setShowModal(false);

    let failed = 0;
    for (const job of jobs) {
      Promise.resolve(downTube.startDownload(job)).catch(() => {
        failed += 1;
        if (failed === jobs.length) {
          notify('Download failed', 'error');
        }
      });
    }

    if (jobs.length > 1) {
      notify(`Started ${jobs.length} downloads`);
    } else {
      notify('Download started');
    }
  }

  function confirmDownload() {
    startDownloads(url, modalFormat, modalQuality, modalAction);
  }

  return (
    <div className="space-y-6">
      <section className="dt-card p-6">
        <div className="dt-section-head">
          <span className="dt-section-icon"><LuYoutube size={20} /></span>
          <div>
            <h1 className="text-xl font-semibold">Download videos & playlists</h1>
            <p className="text-sm dt-muted">Paste a YouTube URL to see its real formats and grab it as MP4, MP3 or 3GP.</p>
          </div>
        </div>

        <div className="mt-6 grid gap-4">
          <div>
            <label className="dt-label">YouTube URL</label>
            <div className="mt-2 flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <LuLink size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
                <input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleFetch(); }}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="dt-input pl-11 pr-11"
                  spellCheck={false}
                />
                <button
                  onClick={handlePaste}
                  title="Paste from clipboard"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center transition hover:bg-[var(--bg-strong)] text-[var(--muted)] hover:text-[var(--text)]"
                >
                  <LuClipboard size={15} />
                </button>
              </div>
              <button
                onClick={() => handleFetch()}
                disabled={loading}
                className="dt-button dt-button-primary min-w-[140px]"
              >
                {loading ? (
                  <span className="flex items-center gap-2">
                    <span className="relative inline-flex items-center justify-center w-6 h-6">
                      <span className="absolute inset-0 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                      <span className="text-[9px] font-bold leading-none text-white">{fetchProgress}%</span>
                    </span>
                    Fetching...
                  </span>
                ) : (
                  <>
                    <LuYoutube size={16} />
                    Fetch
                  </>
                )}
              </button>
            </div>
            {fetchStatus ? (
              <div className="mt-2 flex items-center gap-2 flex-wrap">
                <p className="text-xs dt-muted">{fetchStatus}</p>
                {/cookies/i.test(fetchStatus) ? (
                  <button
                    type="button"
                    onClick={() => onNavigate?.('settings')}
                    className="dt-button dt-button-muted !py-1 !px-2.5 !text-xs"
                  >
                    Open Settings
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          {!videoInfo && !playlistInfo && playlistEntries.length === 0 ? (
            <div className="dt-empty-state">
              <span className="dt-empty-icon"><LuFilm size={24} /></span>
              <div>
                <div className="text-sm font-semibold">No video loaded yet</div>
                <div className="text-xs dt-muted mt-1">
                  Paste a YouTube link above and press Fetch to see its available formats.
                </div>
              </div>
            </div>
          ) : null}

          {videoInfo ? (
            <MediaPreviewCard
              title={videoInfo.title || 'Untitled video'}
              meta={[videoInfo.uploader || 'Unknown channel', formatDuration(videoInfo.duration), formatViews(videoInfo.viewCount)]}
              thumbnail={videoInfo.thumbnail}
              thumbnailAlt="Thumbnail"
            />
          ) : null}

          {playlistInfo ? (
            <MediaPreviewCard
              title={playlistInfo.title || 'Untitled playlist'}
              meta={[playlistInfo.uploader || 'Unknown channel', `${playlistInfo.count || 0} videos`]}
              thumbnail={playlistInfo.thumbnail}
              thumbnailAlt="Playlist thumbnail"
            />
          ) : null}

          {playlistEntries.length > 0 ? (
            <PlaylistVideoList
              entries={playlistEntries}
              selectedIds={selectedVideoIds}
              onSelectionChange={setSelectedVideoIds}
              onDownloadSelected={() => openDownloadModal('selected')}
              isLoading={starting}
            />
          ) : null}

          {/* Single video download button */}
          {videoInfo && !isPlaylist ? (
            <button
              onClick={() => openDownloadModal('single')}
              disabled={starting}
              className="dt-button dt-button-accent w-full disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {starting ? (
                <span className="flex items-center gap-2">
                  <span className="inline-block w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  Starting...
                </span>
              ) : (
                <>
                  <LuDownload size={16} />
                  Download Video
                </>
              )}
            </button>
          ) : null}
        </div>
      </section>

      {/* Download Options Modal */}
      <Modal
        open={showModal}
        title="Download Options"
        description="Pick a format and quality — the list shows what this video actually offers."
        onClose={() => setShowModal(false)}
        footer={
          <>
            <button
              className="dt-button dt-button-muted"
              onClick={() => setShowModal(false)}
            >
              Cancel
            </button>
            <button
              className="dt-button dt-button-primary disabled:opacity-50 disabled:cursor-not-allowed"
              onClick={confirmDownload}
              disabled={modalProbing && modalFormat !== '3gp'}
            >
              <LuDownload size={15} />
              {modalProbing && modalFormat !== '3gp' ? 'Fetching formats…' : 'Start Download'}
            </button>
          </>
        }
      >
        <DownloadOptions
          format={modalFormat}
          quality={modalQuality}
          qualityOptions={modalQualityOptions}
          onFormatChange={setModalFormat}
          onQualityChange={setModalQuality}
          probing={modalProbing}
        />
      </Modal>
    </div>
  );
}
