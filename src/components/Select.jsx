import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconCheck, IconChevronDown } from './icons/Feather.jsx';

const MENU_MAX_HEIGHT = 256;
const MENU_MIN_HEIGHT = 140;
const MENU_GAP = 6;
const VIEWPORT_MARGIN = 8;

export default function Select({
  label,
  value,
  options = [],
  placeholder = 'Select',
  onChange,
  className = '',
  disabled = false
}) {
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState(null);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const selected = options.find((opt) => opt.value === value);
  const display = selected ? selected.label : placeholder;

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_MARGIN - MENU_GAP;
    const spaceAbove = rect.top - VIEWPORT_MARGIN - MENU_GAP;
    const openUp = spaceBelow < Math.min(MENU_MAX_HEIGHT, MENU_MIN_HEIGHT) && spaceAbove > spaceBelow;
    const maxHeight = Math.max(
      MENU_MIN_HEIGHT,
      Math.min(MENU_MAX_HEIGHT, openUp ? spaceAbove : spaceBelow)
    );
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(rect.left, window.innerWidth - rect.width - VIEWPORT_MARGIN)
    );

    const style = {
      position: 'fixed',
      left: `${left}px`,
      width: `${rect.width}px`,
      maxHeight: `${maxHeight}px`,
      zIndex: 1000
    };
    if (openUp) {
      style.bottom = `${window.innerHeight - rect.top + MENU_GAP}px`;
    } else {
      style.top = `${rect.bottom + MENU_GAP}px`;
    }
    setMenuStyle(style);
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  useEffect(() => {
    if (!open) return;

    function handleClick(event) {
      if (rootRef.current?.contains(event.target)) return;
      if (menuRef.current?.contains(event.target)) return;
      setOpen(false);
    }

    function handleEsc(event) {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      event.stopImmediatePropagation();
      setOpen(false);
    }

    function handleReflow(event) {
      if (event?.target && menuRef.current?.contains(event.target)) return;
      updatePosition();
    }

    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleEsc, true);
    window.addEventListener('resize', handleReflow);
    window.addEventListener('scroll', handleReflow, true);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleEsc, true);
      window.removeEventListener('resize', handleReflow);
      window.removeEventListener('scroll', handleReflow, true);
    };
  }, [open, updatePosition]);

  const menu = open && menuStyle ? createPortal(
    <div className="dt-select-menu" role="listbox" ref={menuRef} style={menuStyle}>
      <div className="dt-select-scroll">
        {options.map((opt) => (
          <button
            key={opt.value}
            type="button"
            className={`dt-select-item ${opt.value === value ? 'active' : ''}`}
            role="option"
            aria-selected={opt.value === value}
            onClick={() => {
              onChange?.(opt.value);
              setOpen(false);
            }}
          >
            <span>{opt.label}</span>
            {opt.value === value ? (
              <span className="dt-select-check"><IconCheck size={14} /></span>
            ) : null}
          </button>
        ))}
      </div>
    </div>,
    document.body
  ) : null;

  return (
    <div className={`dt-select-field ${className}`} ref={rootRef}>
      {label ? <div className="dt-label">{label}</div> : null}
      <button
        ref={triggerRef}
        type="button"
        className={`dt-select-trigger ${disabled ? 'dt-select-disabled' : ''}`}
        onClick={() => { if (!disabled) setOpen((prev) => !prev); }}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className={`dt-select-value ${selected ? '' : 'dt-muted'}`}>{display}</span>
        <span className={`dt-select-caret ${open ? 'open' : ''}`}>
          <IconChevronDown size={16} />
        </span>
      </button>
      {menu}
    </div>
  );
}
