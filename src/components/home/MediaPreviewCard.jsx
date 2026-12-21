import React from 'react';
import { LuPlay, LuClock } from 'react-icons/lu';

export function MediaPreviewCard({ title, subtitle, meta = [], thumbnail, thumbnailAlt }) {
  const hasDuration = meta.some((m) => /\d+:\d{2}/.test(m));

  return (
    <div className="dt-card-soft p-4 flex flex-col md:flex-row gap-4 items-stretch md:items-center">
      {/* Thumbnail with play overlay */}
      <div className="relative w-full md:w-52 h-32 rounded-2xl overflow-hidden bg-[var(--bg-strong)] shrink-0 group">
        {thumbnail ? (
          <img
            src={thumbnail}
            alt={thumbnailAlt}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        ) : null}
        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition" />
        <div className="absolute inset-0 flex items-center justify-center">
          <span
            className="w-11 h-11 rounded-full flex items-center justify-center text-white"
            style={{ background: 'linear-gradient(135deg, var(--brand), var(--accent))' }}
          >
            <LuPlay size={18} className="ml-0.5" />
          </span>
        </div>
      </div>

      {/* Metadata */}
      <div className="flex-1 min-w-0 flex flex-col justify-center">
        <div className="text-base font-semibold leading-snug line-clamp-2">{title}</div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs dt-muted">
          {meta.map((item, i) => (
            <React.Fragment key={i}>
              {i > 0 ? (
                <span className="w-1 h-1 rounded-full" style={{ background: 'var(--border-strong)' }} />
              ) : null}
              <span className="inline-flex items-center gap-1">
                {i === meta.length - 1 && hasDuration ? <LuClock size={12} /> : null}
                {item}
              </span>
            </React.Fragment>
          ))}
        </div>
        {subtitle ? <div className="sr-only">{subtitle}</div> : null}
      </div>
    </div>
  );
}
