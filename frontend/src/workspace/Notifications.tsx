import React, { useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { timeAgo, useWs } from './ui';

/** Bell with an unread count; opening it marks everything read. */
export const NotificationBell: React.FC<{ onOpenLink?: (link: string) => void }> = ({ onOpenLink }) => {
  const { view, run } = useWs();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const unread = view.notifications.filter((n) => !n.read).length;

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const toggle = () => {
    setOpen(!open);
    if (!open && unread > 0) void run('readNotifications', {});
  };

  return (
    <div className="relative" ref={ref}>
      <button onClick={toggle} className="bell ws-btn ws-btn-ghost ws-btn-sm relative" aria-expanded={open} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
        <Bell size={18} />
        {unread > 0 && (
          <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--red)] text-white text-[10px] leading-4 text-center">{unread > 9 ? '9+' : unread}</span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-[min(92vw,360px)] ws-card shadow-xl z-50 ws-fade-in">
          <div className="ws-card-header">
            <span className="ws-card-title">Notifications</span>
          </div>
          <NotificationList limit={12} onOpenLink={(l) => { setOpen(false); onOpenLink?.(l); }} />
        </div>
      )}
    </div>
  );
};

export const NotificationList: React.FC<{ limit?: number; onOpenLink?: (link: string) => void }> = ({ limit = 50, onOpenLink }) => {
  const { view } = useWs();
  const items = view.notifications.slice(0, limit);
  if (items.length === 0) return <div className="p-6 text-center text-[13px] ws-muted">You're all caught up.</div>;
  return (
    <ul className="max-h-[420px] overflow-y-auto divide-y divide-[var(--line)]">
      {items.map((n) => (
        <li key={n.id}>
          <button onClick={() => n.link && onOpenLink?.(n.link)} className="w-full text-left px-4 py-3 hover:bg-[var(--panel-2)] flex gap-3">
            <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${n.read ? 'bg-transparent' : 'bg-[var(--accent)]'}`} />
            <span className="flex-1 min-w-0">
              <span className="block text-[13px] leading-snug">{n.text}</span>
              <span className="block text-[11px] ws-faint mt-0.5">{timeAgo(n.at)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
};
