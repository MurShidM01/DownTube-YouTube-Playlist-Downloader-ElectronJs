import React, { useEffect, useMemo, useRef, useState } from 'react';
import { IconCheck, IconChevronDown } from '../icons/Feather.jsx';
import { LuChevronDown } from 'react-icons/lu';

const BATCH_SIZE = 30;

function Checkbox({ checked, onChange }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onChange?.();
      }}
      role="checkbox"
      aria-checked={checked}
      className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition active:scale-90 ${
        checked
          ? 'bg-[var(--brand)] border-[var(--brand)]'
          : 'border-[var(--border)] bg-transparent hover:border-[var(--brand)]'
      }`}
    >
      {checked ? <IconCheck size={12} className="text-white" /> : null}
    </button>
  );
}

function Thumbnail({ entryId, alt }) {
  const [errored, setErrored] = useState(false);
  const src = `https://i.ytimg.com/vi/${entryId}/hqdefault.jpg`;

  if (errored) {
    return (
      <div className="w-[60px] h-[45px] rounded-lg bg-[var(--bg-strong)] flex items-center justify-center shrink-0">
        <IconChevronDown size={16} className="text-[var(--muted)] rotate-90" />
      </div>
    );
  }

  return (
    <div className="w-[60px] h-[45px] rounded-lg overflow-hidden bg-[var(--bg-strong)] shrink-0">
      <img
        src={src}
        alt={alt}
        className="w-full h-full object-cover"
        loading="lazy"
        onError={() => setErrored(true)}
      />
    </div>
  );
}

export function PlaylistVideoList({
  entries,
  selectedIds,
  onSelectionChange,
  onDownloadSelected,
  isLoading
}) {
  const [visibleCount, setVisibleCount] = useState(BATCH_SIZE);
  const sentinelRef = useRef(null);
  const containerRef = useRef(null);

  const total = entries.length;
  const hasMore = visibleCount < total;

  // "Select all" applies to the ENTIRE playlist — not just the loaded batch
  const allSelected = useMemo(
    () => total > 0 && selectedIds.length === total,
    [selectedIds, total]
  );
  const selectedCount = selectedIds.length;

  const visibleEntries = useMemo(
    () => entries.slice(0, visibleCount),
    [entries, visibleCount]
  );

  // Load more when the sentinel scrolls into view
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore) return;

    const observer = new IntersectionObserver(
      (entriesObs) => {
        if (entriesObs[0]?.isIntersecting) {
          setVisibleCount((prev) => Math.min(total, prev + BATCH_SIZE));
        }
      },
      { root: containerRef.current, rootMargin: '200px' }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, total]);

  // Reset the visible batch when the playlist changes
  useEffect(() => {
    setVisibleCount(Math.min(BATCH_SIZE, total || BATCH_SIZE));
  }, [total]);

  function toggleSelection(id) {
    const next = selectedIds.includes(id)
      ? selectedIds.filter((sid) => sid !== id)
      : [...selectedIds, id];
    onSelectionChange(next);
  }

  function handleSelectAll() {
    if (allSelected) {
      onSelectionChange([]);
    } else {
      onSelectionChange(entries.map((e) => e.id));
    }
  }

  if (!entries || entries.length === 0) return null;

  return (
    <div className="dt-card-soft p-4 space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold">Videos ({total})</span>
        <span className="text-xs dt-muted">{selectedCount > 0 ? `${selectedCount} selected` : ''}</span>
      </div>

      {/* Select all row — selects the whole playlist */}
      <div
        className="flex items-center gap-3 px-1 py-1.5 cursor-pointer select-none"
        onClick={handleSelectAll}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleSelectAll();
          }
        }}
      >
        <Checkbox checked={allSelected} onChange={handleSelectAll} />
        <span className="text-xs font-semibold dt-muted">
          {allSelected ? `Deselect all (${total})` : `Select all videos (${total})`}
        </span>
      </div>

      {/* Scrollable video list with infinite scroll */}
      <div
        ref={containerRef}
        className="space-y-1.5 max-h-[440px] overflow-y-auto pr-1 -mr-1"
      >
        {visibleEntries.map((entry, idx) => {
          const isSelected = selectedIds.includes(entry.id);
          return (
            <div
              key={entry.id}
              className={`flex items-center gap-3 px-3 py-2 rounded-xl transition cursor-pointer ${
                isSelected ? 'bg-[var(--brand)]/8' : 'hover:bg-[var(--bg-strong)]/50'
              }`}
              onClick={() => toggleSelection(entry.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  toggleSelection(entry.id);
                }
              }}
            >
              <Checkbox checked={isSelected} onChange={() => toggleSelection(entry.id)} />
              <Thumbnail entryId={entry.id} alt={entry.title} />
              <span className="flex-1 text-sm font-medium truncate min-w-0">{entry.title}</span>
              <span className="text-[11px] dt-muted shrink-0 font-semibold">#{idx + 1}</span>
            </div>
          );
        })}

        {/* Sentinel for infinite scroll */}
        {hasMore ? (
          <div ref={sentinelRef} className="flex items-center justify-center gap-2 py-3 text-xs dt-muted">
            <LuChevronDown size={14} />
            Scroll for more…
          </div>
        ) : (
          <div className="py-3 text-center text-xs dt-muted">All {total} videos loaded</div>
        )}
      </div>

      {/* Download button */}
      <button
        onClick={onDownloadSelected}
        disabled={selectedCount === 0 || isLoading}
        className="dt-button dt-button-primary w-full disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {isLoading ? (
          <span className="flex items-center gap-2">
            <span className="inline-block w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
            Starting...
          </span>
        ) : (
          `Download Selected (${selectedCount})`
        )}
      </button>
    </div>
  );
}
