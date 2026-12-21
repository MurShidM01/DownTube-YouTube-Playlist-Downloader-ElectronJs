import React, { useEffect } from 'react';
import { LuX } from 'react-icons/lu';

export default function Modal({ open, title, description, children, onClose, footer }) {
  useEffect(() => {
    if (!open) return;
    function handleKey(event) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose?.();
      }
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 dt-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <div
        className="dt-card w-full max-w-lg p-6 dt-modal-card"
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <h3 className="text-xl font-semibold">{title}</h3>
            {description ? <p className="mt-1 text-sm dt-muted">{description}</p> : null}
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-900 hover:bg-[var(--surface-soft)] transition active:scale-90"
            title="Close"
            aria-label="Close dialog"
          >
            <LuX size={18} />
          </button>
        </div>
        <div className="mt-5 space-y-5">{children}</div>
        {footer ? (
          <div className="mt-6 pt-5 border-t border-[var(--border)] flex gap-3 justify-end">{footer}</div>
        ) : null}
      </div>
    </div>
  );
}
