import React from 'react';
import { LuHouse, LuDownload, LuMusic, LuSettings } from 'react-icons/lu';

const items = [
  { id: 'home', label: 'Home', icon: LuHouse },
  { id: 'downloads', label: 'Downloads', icon: LuDownload },
  { id: 'converter', label: 'Converter', icon: LuMusic },
  { id: 'settings', label: 'Settings', icon: LuSettings }
];

export default function MobileNav({ active, onChange, disabledIds = [], badge = 0 }) {
  return (
    <div className="dt-bottom-nav">
      <div className="dt-bottom-nav-card">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          const isDisabled = disabledIds.includes(item.id);
          const showBadge = item.id === 'downloads' && badge > 0;
          return (
            <button
              key={item.id}
              disabled={isDisabled}
              onClick={() => {
                if (!isDisabled) onChange(item.id);
              }}
              className={`dt-bottom-item relative ${isActive ? 'active' : ''} ${
                isDisabled ? 'opacity-40 cursor-not-allowed' : ''
              }`}
              title={item.label}
            >
              <span className="relative">
                <Icon size={16} className="dt-bottom-icon" />
                {showBadge ? (
                  <span className="dt-nav-badge">{badge > 999 ? '999+' : badge}</span>
                ) : null}
              </span>
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
