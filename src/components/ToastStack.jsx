import React from 'react';
import { LuCircleAlert, LuCircleCheck, LuInfo } from 'react-icons/lu';

const ICONS = {
  error: LuCircleAlert,
  success: LuCircleCheck,
  info: LuInfo
};

const CLASSES = {
  error: 'dt-toast dt-toast-error',
  success: 'dt-toast dt-toast-success',
  info: 'dt-toast dt-toast-info'
};

export default function ToastStack({ toasts }) {
  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2">
      {toasts.map((toast) => {
        const variant = ICONS[toast.variant] ? toast.variant : 'info';
        const Icon = ICONS[variant];
        return (
          <div key={toast.id} className={CLASSES[variant]}>
            <span className="dt-toast-icon">
              <Icon size={16} />
            </span>
            <span className="leading-snug break-words">{toast.message}</span>
          </div>
        );
      })}
    </div>
  );
}
