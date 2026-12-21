import React from 'react';
import { LuVideo, LuMusic, LuSmartphone, LuLoaderCircle, LuSparkles } from 'react-icons/lu';
import Select from '../Select.jsx';

const FORMATS = [
  {
    value: 'mp4',
    label: 'MP4',
    sub: 'Video + audio',
    icon: LuVideo,
    hint: '1080p · 720p · 480p…'
  },
  {
    value: 'mp3',
    label: 'MP3',
    sub: 'Audio only',
    icon: LuMusic,
    hint: '320k · 256k · 128k…'
  },
  {
    value: '3gp',
    label: '3GP',
    sub: 'Keypad phones',
    icon: LuSmartphone,
    hint: '176×144 · H.263 + AMR'
  }
];

export function DownloadOptions({ format, quality, qualityOptions, onFormatChange, onQualityChange, probing }) {
  const is3gp = format === '3gp';
  const busy = probing && !is3gp;
  return (
    <div className="space-y-5">
      {/* Format cards */}
      <div>
        <div className="dt-label mb-2">Format</div>
        <div className="grid grid-cols-3 gap-3">
          {FORMATS.map((f) => {
            const active = format === f.value;
            const Icon = f.icon;
            return (
              <button
                key={f.value}
                onClick={() => onFormatChange(f.value)}
                className={`relative rounded-2xl p-4 text-left transition border-2 ${
                  active
                    ? 'border-[var(--brand)] bg-[var(--surface-soft)]'
                    : 'border-[var(--border)] hover:border-[var(--border-strong)]'
                }`}
              >
                {active ? (
                  <span className="absolute top-3 right-3 w-2 h-2 rounded-full bg-[var(--brand)] shadow" />
                ) : null}
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${active ? 'bg-[var(--brand)] text-white' : 'bg-[var(--surface-soft)] text-[var(--muted)]'}`}>
                  <Icon size={18} />
                </div>
                <div className="mt-3 text-sm font-semibold flex items-center gap-2">{f.label}</div>
                <div className="text-xs dt-muted">{f.sub}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Quality */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="dt-label">Quality</div>
          {busy ? (
            <span className="inline-flex items-center gap-1.5 text-xs dt-muted">
              <LuLoaderCircle size={13} className="animate-spin" />
              Fetching {format.toUpperCase()} formats…
            </span>
          ) : null}
        </div>
        <Select
          label=""
          value={quality}
          options={qualityOptions}
          onChange={onQualityChange}
          disabled={busy}
        />
        {!busy ? (
          <div className="mt-2 flex items-center gap-1.5 text-xs dt-muted">
            <LuSparkles size={13} className="text-[var(--accent)]" />
            {is3gp
              ? '3GP converts to 176×144 H.263 video + AMR audio for keypad phones.'
              : qualityOptions.length > 1
              ? `${qualityOptions.length - 1} real ${format.toUpperCase()} options found. Auto picks the best.`
              : 'Auto picks the best format available.'}
          </div>
        ) : null}
      </div>
    </div>
  );
}
