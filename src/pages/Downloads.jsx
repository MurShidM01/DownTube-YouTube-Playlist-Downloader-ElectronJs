import React, { useEffect, useRef, useState } from 'react';
import { IconPlay } from '../components/icons/Feather.jsx';
import { LuPause, LuPlay, LuX, LuWifiOff, LuDownload, LuHistory } from 'react-icons/lu';
import Modal from '../components/Modal.jsx';
import { downTube } from '../services/downTube.js';
import { useDownloads } from '../hooks/useDownloads.js';

function getVideoId(url) {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtu.be')) return u.pathname.replace('/', '');
    if (u.pathname.startsWith('/shorts/')) return u.pathname.split('/')[2] || '';
    return u.searchParams.get('v') || '';
  } catch {
    return '';
  }
}

function getThumbnail(url) {
  const id = getVideoId(url);
  if (!id) return '';
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

function PauseIcon({ size = 14 }) {
  return <LuPause size={size} />;
}

function XIcon({ size = 14 }) {
  return <LuX size={size} />;
}

export default function Downloads({ notify, settings }) {
  const { active, history, refresh } = useDownloads();
  const hasDownloading = active.some((item) => !item.paused);
  const hasPaused = active.some((item) => item.paused);
  const [confirmClear, setConfirmClear] = useState(false);
  const [completeInfo, setCompleteInfo] = useState(null);
  const [networkOffline, setNetworkOffline] = useState(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  function displayTitle(item) {
    if (item?.title) return item.title;
    if (item?.path) {
      const name = item.path.split(/[/\\]/).pop();
      return name || item.url;
    }
    return item?.url || 'download';
  }

  useEffect(() => {
    const unsubscribe = downTube.onDone((data) => {
      refresh();
      if (!data?.outDir) return;

      const prefs = settingsRef.current || {};
      if (prefs.openFolderOnComplete) {
        downTube.openPath(data.outDir);
      }

      if (prefs.showCompleteDialog) {
        setCompleteInfo({
          completed: data.completed || data.totalItems || 1,
          total: data.totalItems || 1,
          outDir: data.outDir
        });
      }
    });
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [refresh]);

  // Network connectivity monitoring — pause/resume indicator
  useEffect(() => {
    let mounted = true;
    downTube.getNetworkStatus?.()
      .then((status) => {
        if (mounted && status) setNetworkOffline(status.online === false);
      })
      .catch(() => {});
    const unsubscribe = downTube.onNetworkChange((status) => {
      setNetworkOffline(status === 'offline');
    });
    return () => {
      mounted = false;
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, []);

  const recent = [...history].reverse().slice(0, 100);

  async function handleOpen(item) {
    if (item?.path) {
      const res = await downTube.showItemInFolder(item.path);
      if (!res?.ok) {
        const lastSep = Math.max(item.path.lastIndexOf('/'), item.path.lastIndexOf('\\'));
        const dir = lastSep > 0 ? item.path.slice(0, lastSep) : '';
        if (dir) await downTube.openPath(dir);
      }
    }
  }

  async function handlePauseResume(item) {
    const res = item.paused
      ? await downTube.resumeDownload(item.id)
      : await downTube.pauseDownload(item.id);
    if (res && res.ok === false) {
      notify(res.message || 'Failed to pause/resume download', 'error');
    }
  }

  async function handleCancel(item) {
    await downTube.cancel(item.id);
    refresh();
    notify('Download cancelled');
  }

  return (
    <div className="space-y-6">
      <section className="dt-card p-6">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="dt-section-head">
            <span className="dt-section-icon"><LuDownload size={20} /></span>
            <div>
              <h2 className="text-xl font-semibold">Active downloads</h2>
              <p className="text-sm dt-muted">Monitor progress, speed, and remaining time.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {hasDownloading ? (
              <button
                onClick={async () => {
                  const res = await downTube.pauseAllDownloads();
                  if (res && res.ok === false) notify(res.message || 'Failed to pause downloads', 'error');
                }}
                className="dt-button dt-button-muted !py-2 !px-3 !text-xs"
                title="Pause all active downloads"
              >
                <LuPause size={14} />
                Pause All
              </button>
            ) : null}
            {hasPaused ? (
              <button
                onClick={async () => {
                  const res = await downTube.resumeAllDownloads();
                  if (res && res.ok === false) notify(res.message || 'Failed to resume downloads', 'error');
                }}
                className="dt-button dt-button-primary !py-2 !px-3 !text-xs"
                title="Resume all paused downloads"
              >
                <LuPlay size={14} />
                Start All
              </button>
            ) : null}
          </div>
        </div>
        <div className="mt-4 space-y-3">
          {networkOffline ? (
            <div className="dt-card-soft p-4 rounded-xl flex items-center justify-between" style={{ borderLeft: '3px solid var(--warning)' }}>
              <div className="flex items-center gap-3">
                <LuWifiOff size={20} className="shrink-0" style={{ color: 'var(--warning)' }} />
                <div>
                  <p className="text-sm font-semibold">Network offline</p>
                  <p className="text-xs dt-muted">Downloads will auto-resume when connection is restored.</p>
                </div>
              </div>
              <button
                onClick={() => downTube.resumeAllDownloads()}
                className="dt-button dt-button-accent text-sm px-3 py-1"
                title="Resume all paused downloads"
              >
                Resume all
              </button>
            </div>
          ) : null}
          {active.length === 0 ? (
            <div className="dt-empty-state">
              <span className="dt-empty-icon"><LuDownload size={24} /></span>
              <div>
                <div className="text-sm font-semibold">No active downloads</div>
                <div className="text-xs dt-muted mt-1">Start a download from the Home page and it will appear here.</div>
              </div>
            </div>
          ) : (
            active.map((item) => {
              const downloadPct = Math.round(item.percent || 0);
              const convertPct = Math.round(item.convertPercent || 0);
              const phase = item.phase || 'downloading';
              const isConverting = phase === 'converting';
              const isMerging = phase === 'merging';
              const isPreparing = phase === 'downloading' && downloadPct >= 100;
              const showIndeterminate = ((isConverting || isMerging) && !convertPct)
                || (phase === 'downloading' && item.indeterminate)
                || isPreparing;
              const displayPct = (isConverting || isMerging) ? convertPct : downloadPct;
              const percentText = showIndeterminate ? '—' : `${displayPct}%`;
              const isPaused = !!item.paused;
              const statusLabel = isPaused
                ? 'Paused'
                : isConverting
                ? 'Converting'
                : isMerging
                ? 'Merging'
                : isPreparing
                ? 'Preparing'
                : 'Downloading';
              return (
                <div key={item.id} className="dt-card-soft p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold truncate">{displayTitle(item)}</span>
                        <span className="dt-badge shrink-0">{(item.format || 'MP4').toUpperCase()}</span>
                      </div>
                      <div className="mt-1.5 text-xs dt-muted flex flex-wrap items-center gap-3">
                        {isConverting || isMerging || isPreparing ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="inline-block w-3 h-3 border-2 border-[var(--text)]/30 border-t-[var(--text)] rounded-full animate-spin" />
                            {isConverting
                              ? `Converting to ${(item.format || 'MP3').toUpperCase()}…`
                              : isMerging
                              ? 'Merging audio + video…'
                              : 'Preparing conversion…'}
                          </span>
                        ) : (
                          <>
                            <span>{item.size || '—'}</span>
                            <span>{item.speed || '—'}</span>
                            <span>{item.eta && item.eta !== 'NA' && item.eta !== 'Unknown' ? `ETA ${item.eta}` : '—'}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`dt-pill !py-0.5 ${isPaused ? 'opacity-60' : ''}`}
                        title={statusLabel}
                      >
                        {statusLabel}
                      </span>
                      <div className="text-sm font-semibold tabular-nums">{percentText}</div>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-3">
                    <div className="flex-1 h-2 rounded-full dt-progress-track">
                      {showIndeterminate ? (
                        <div className="h-full dt-progress-indeterminate" />
                      ) : (
                        <div className="h-full dt-progress-bar" style={{ width: `${displayPct}%`, opacity: isPaused ? 0.5 : 1 }} />
                      )}
                    </div>
                  </div>

                  <div className="mt-2 flex items-center justify-end gap-1">
                    <button
                      onClick={() => handlePauseResume(item)}
                      className="w-8 h-8 rounded-xl flex items-center justify-center transition hover:bg-[var(--bg-strong)] text-[var(--text)]"
                      title={isPaused ? 'Resume' : 'Pause'}
                    >
                      {isPaused ? (
                        <IconPlay size={15} />
                      ) : (
                        <PauseIcon size={15} />
                      )}
                    </button>
                    <button
                      onClick={() => handleCancel(item)}
                      className="w-8 h-8 rounded-xl flex items-center justify-center transition hover:bg-rose-100 hover:text-rose-600"
                      title="Cancel"
                    >
                      <XIcon size={15} className="text-[var(--muted)]" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      <section className="dt-card p-6">
        <div className="flex items-center justify-between">
          <div className="dt-section-head">
            <span className="dt-section-icon"><LuHistory size={20} /></span>
            <div>
              <h2 className="text-xl font-semibold">Recent downloads</h2>
              <p className="text-sm dt-muted">Quick access to finished files.</p>
            </div>
          </div>
          <button
            onClick={() => setConfirmClear(true)}
            className="dt-button dt-button-muted"
          >
            Clear history
          </button>
        </div>
        <div className="mt-4 space-y-2">
          {recent.length === 0 ? (
            <div className="dt-card-soft p-6 text-center dt-muted">No downloads yet.</div>
          ) : (
            recent.map((item) => {
              const thumb = getThumbnail(item.url);
              return (
                <button
                  key={`${item.path}-${item.completedAt}`}
                  className="dt-card-soft p-3 w-full text-left hover:bg-black/5 flex items-center gap-3"
                  onClick={() => handleOpen(item)}
                >
                  <div className="relative w-16 h-12 rounded-xl overflow-hidden bg-[var(--bg-strong)] flex-shrink-0">
                    {thumb ? <img src={thumb} alt="thumb" className="w-full h-full object-cover" /> : null}
                    <div className="absolute bottom-1 right-1 w-6 h-6 rounded-full bg-white/90 flex items-center justify-center">
                      <IconPlay size={12} className="text-slate-700" />
                    </div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold truncate">{item.title}</div>
                    <div className="mt-1 text-xs dt-muted">{new Date(item.completedAt).toLocaleString()}</div>
                  </div>
                  <span className="dt-badge">{(item.format || 'file').toUpperCase()}</span>
                </button>
              );
            })
          )}
        </div>
      </section>

      <Modal
        open={confirmClear}
        title="Clear download history"
        description="This will remove all stored download history."
        onClose={() => setConfirmClear(false)}
      >
        <div className="flex gap-3 justify-end">
          <button
            className="dt-button dt-button-muted"
            onClick={() => setConfirmClear(false)}
          >
            Cancel
          </button>
          <button
            className="dt-button bg-rose-500 text-white"
            onClick={async () => {
              await downTube.clearHistory();
              setConfirmClear(false);
              refresh();
              notify('History cleared');
            }}
          >
            Clear
          </button>
        </div>
      </Modal>

      <Modal
        open={!!completeInfo}
        title="Downloads complete"
        description={completeInfo ? `${completeInfo.completed} of ${completeInfo.total} item(s) finished` : ''}
        onClose={() => setCompleteInfo(null)}
      >
        {completeInfo ? (
          <div className="space-y-3">
            <div className="text-xs dt-muted break-all">{completeInfo.outDir}</div>
            <div className="flex gap-3 justify-end">
              <button
                className="dt-button dt-button-muted"
                onClick={() => setCompleteInfo(null)}
              >
                Close
              </button>
              <button
                className="dt-button dt-button-primary"
                onClick={() => {
                  downTube.openPath(completeInfo.outDir);
                  setCompleteInfo(null);
                }}
              >
                Open folder
              </button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
