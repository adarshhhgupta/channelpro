import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LogOut, X } from 'lucide-react';
import type { WsCommand, WsView } from './engine';

/* ------------------------------- Context -------------------------------- */

export interface WorkspaceCtx {
  view: WsView;
  run: <T = unknown>(name: WsCommand, body: unknown, success?: string | ((r: T) => string)) => Promise<T | null>;
  /** Like run, but hands errors back instead of showing them (for "approve anyway?" style flows). `quiet` leaves out the stamped slip. */
  attempt: <T = unknown>(name: WsCommand, body: unknown, quiet?: boolean) => Promise<{ ok: true; result: T } | { ok: false; error: string }>;
  toast: (msg: string, error?: boolean) => void;
  /** Will this be on the screen at once, before the server has answered? Then nobody has to wait for the answer. */
  foreseen: (name: WsCommand, body: unknown) => boolean;
  refresh: () => Promise<void>;
  logout: () => void;
  /** Only in the live demo: its working day. */
  day?: { state: 'before' | 'running' | 'paused' | 'over'; press: () => void };
}

export const WsContext = createContext<WorkspaceCtx | null>(null);

export function useWs(): WorkspaceCtx {
  const ctx = useContext(WsContext);
  if (!ctx) throw new Error('useWs outside workspace');
  return ctx;
}

/* ------------------------------ Formatting ------------------------------ */

export const rupees = (paise: number, decimals = false) =>
  `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: decimals ? 2 : 0, maximumFractionDigits: decimals ? 2 : 0 })}`;

/** "1,250.50" or "1250" typed by a person, to paise. */
export const toPaise = (value: string): number => Math.round(Number(String(value).replace(/[₹,\s]/g, '')) * 100);

export const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso.length === 10 ? `${iso}T00:00:00+05:30` : iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }) : '—';

export const fmtTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '—';

export const fmtDateTime = (iso: string) => `${fmtDate(iso)}, ${fmtTime(iso)}`;

export const timeAgo = (iso: string) => {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return fmtDate(iso);
};

export const greeting = () => {
  const h = Number(new Date().toLocaleString('en-IN', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

/* ------------------------------ Components ------------------------------ */

export const Card: React.FC<{ title?: React.ReactNode; action?: React.ReactNode; className?: string; children: React.ReactNode; pad?: boolean }> = ({
  title,
  action,
  className = '',
  children,
  pad = false,
}) => (
  <section className={`ws-card ${className}`}>
    {(title || action) && (
      <header className="ws-card-header">
        <h3 className="ws-card-title">{title}</h3>
        {action}
      </header>
    )}
    <div className={pad ? 'p-4 sm:p-5' : ''}>{children}</div>
  </section>
);

export const Kpi: React.FC<{ label: string; value: string; hint?: string; tone?: 'good' | 'warn' | 'bad'; icon?: React.ReactNode; onClick?: () => void }> = ({
  label,
  value,
  hint,
  tone,
  icon,
  onClick,
}) => {
  const Tag = onClick ? 'button' : 'div';
  const color = tone === 'good' ? 'text-[var(--green)]' : tone === 'warn' ? 'text-[var(--amber)]' : tone === 'bad' ? 'text-[var(--red)]' : 'ws-muted';
  return (
    <Tag onClick={onClick} className={`ws-card p-4 text-left w-full ${onClick ? 'hover:border-[var(--ink-faint)] transition-colors' : ''}`}>
      <div className="flex items-center justify-between text-[12px] ws-muted">
        <span>{label}</span>
        {icon && <span className="ws-faint">{icon}</span>}
      </div>
      <div className="ws-kpi-value mt-1.5">{value}</div>
      {hint && <div className={`text-[11.5px] mt-1 ${color}`}>{hint}</div>}
    </Tag>
  );
};

export const Badge: React.FC<{ tone?: 'good' | 'warn' | 'bad' | 'ink' | 'plain'; children: React.ReactNode }> = ({ tone = 'plain', children }) => (
  <span className={`ws-badge ${tone !== 'plain' ? `ws-badge-${tone}` : ''}`}>{children}</span>
);

export const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode; className?: string }> = ({ label, hint, children, className = '' }) => (
  <label className={`block ${className}`}>
    <span className="ws-label">{label}</span>
    {children}
    {hint && <span className="block text-[11px] ws-faint mt-1">{hint}</span>}
  </label>
);

export const Empty: React.FC<{ icon?: React.ReactNode; title: string; body?: string; action?: React.ReactNode }> = ({ icon, title, body, action }) => (
  <div className="text-center py-10 px-6">
    {icon && <div className="mx-auto mb-3 w-10 h-10 rounded-full bg-[var(--panel-2)] border border-[var(--line)] flex items-center justify-center ws-muted">{icon}</div>}
    <div className="font-medium text-[14px]">{title}</div>
    {body && <p className="text-[12.5px] ws-muted mt-1 max-w-sm mx-auto">{body}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const Bar: React.FC<{ value: number; max: number }> = ({ value, max }) => {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className={`ws-bar ${pct >= 95 ? 'is-bad' : pct >= 80 ? 'is-warn' : ''}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
};

export const Modal: React.FC<{ title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }> = ({
  title,
  onClose,
  children,
  footer,
  wide,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  // The keyboard goes into the dialog, and afterwards back to where it was.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (!box.current?.contains(before)) box.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  // The second half of a double press on the button that opened this is not meant for it. It would close it, or save it.
  const opened = useRef(Date.now());
  const isEcho = (e: React.MouseEvent) => e.detail > 1 && Date.now() - opened.current < 600;
  return createPortal(
    <div
      className="ws-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && !isEcho(e) && onClose()}
      onClickCapture={(e) => {
        if (!isEcho(e)) return;
        e.stopPropagation();
        e.preventDefault();
      }}
    >
      <div ref={box} tabIndex={-1} className={`ws-modal outline-none ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--line)] sticky top-0 bg-[var(--panel)] z-10">
          <h2 className="ws-card-title text-[15.5px]">{title}</h2>
          <button onClick={onClose} className="ws-btn ws-btn-ghost ws-btn-sm" aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="p-5 space-y-4">{children}</div>
        {footer && <div className="px-5 py-4 border-t border-[var(--line)] flex justify-end gap-2 sticky bottom-0 bg-[var(--panel)]">{footer}</div>}
      </div>
    </div>,
    document.body
  );
};

export const Tabs = <T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (t: T) => void }) => (
  <div className="flex gap-1 border-b border-[var(--line)] overflow-x-auto">
    {tabs.map((t) => (
      <button key={t.id} onClick={() => onChange(t.id)} className={`ws-tab ${value === t.id ? 'is-active' : ''}`}>
        {t.label}
        {t.count !== undefined && t.count > 0 && <span className="ml-1.5 ws-badge" style={{ height: 18, fontSize: 10.5 }}>{t.count}</span>}
      </button>
    ))}
  </div>
);

export const PageHeader: React.FC<{ title: string; subtitle?: string; actions?: React.ReactNode }> = ({ title, subtitle, actions }) => (
  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5">
    <div>
      <h1 className="ws-h1">{title}</h1>
      {subtitle && <p className="text-[13px] ws-muted mt-1">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
  </div>
);

/** Leaves the workspace. Nobody is logged in to the live demo, so there it goes back to the main page. */
export const LogOutButton: React.FC = () => {
  const { logout, view } = useWs();
  const label = view.tenant.isDemo ? 'Leave the demo' : 'Log out';
  return (
    <button className="ws-btn ws-btn-ghost ws-btn-sm" onClick={logout} title={label} aria-label={label}>
      <LogOut size={15} />
    </button>
  );
};

/** Opens the login page with the workspace code, and the number if it is for one person, filled in. */
export const loginLink = (code: string, phone?: string | null) => `${window.location.origin}/login?${new URLSearchParams({ code, ...(phone && { phone }) })}`;

/** A PIN shown once, with a ready-to-send message. */
export const PinReveal: React.FC<{ name: string; phone: string | null; pin: string; code: string; onClose: () => void }> = ({ name, phone, pin, code, onClose }) => {
  const { toast, view } = useWs();
  // The link fills in the code and the number, so only the PIN is left to type
  const msg = `Hello ${name}, your ChannelPro login:\n${loginLink(code, phone)}\nPIN: ${pin}\n\nIf it asks: workspace code ${code}, mobile ${phone}.`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(msg);
      toast('Login details copied');
    } catch {
      toast('Copy is blocked in this browser; write the PIN down', true);
    }
  };
  return (
    <Modal title={`Login for ${name}`} onClose={onClose} footer={<button className="ws-btn ws-btn-primary" onClick={onClose}>Done</button>}>
      <p className="text-[13px] ws-muted">
        {view.tenant.isDemo ? `In your own account you would send these details to ${name}. Here, choose ${name} under “See it as” at the top.` : `Share these details with ${name}. The PIN is shown only now; you can reset it later from Team or Settings.`}
      </p>
      <div className="grid grid-cols-3 gap-3 text-center">
        <div className="ws-card p-3">
          <div className="text-[11px] ws-muted">Workspace code</div>
          <div className="font-semibold mono mt-1">{code}</div>
        </div>
        <div className="ws-card p-3">
          <div className="text-[11px] ws-muted">Phone</div>
          <div className="font-semibold mono mt-1">{phone}</div>
        </div>
        <div className="ws-card p-3">
          <div className="text-[11px] ws-muted">PIN</div>
          <div className="font-semibold mono mt-1 tracking-widest">{pin}</div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="ws-btn" onClick={() => void copy()}>Copy message</button>
        <a className="ws-btn" href={`https://wa.me/91${phone}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer">Send on WhatsApp</a>
      </div>
    </Modal>
  );
};

/** Ask once before something the person may regret. */
export function useConfirm() {
  const [state, setState] = useState<{ text: string; resolve: (ok: boolean) => void } | null>(null);
  const ask = (text: string) => new Promise<boolean>((resolve) => setState({ text, resolve }));
  const node = state ? (
    <Modal
      title="Please confirm"
      onClose={() => {
        state.resolve(false);
        setState(null);
      }}
      footer={
        <>
          <button className="ws-btn" onClick={() => { state.resolve(false); setState(null); }}>Back</button>
          <button className="ws-btn ws-btn-primary" onClick={() => { state.resolve(true); setState(null); }}>Yes, continue</button>
        </>
      }
    >
      <p className="text-[13.5px]">{state.text}</p>
    </Modal>
  ) : null;
  return { ask, node };
}

export const STATUS_LABEL: Record<string, { label: string; tone: 'good' | 'warn' | 'bad' | 'ink' | 'plain' }> = {
  placed: { label: 'To approve', tone: 'warn' },
  approved: { label: 'Approved', tone: 'plain' },
  out_for_delivery: { label: 'Out for delivery', tone: 'ink' },
  delivered: { label: 'Delivered', tone: 'good' },
  cancelled: { label: 'Cancelled', tone: 'bad' },
  sent: { label: 'Sent', tone: 'warn' },
  accepted: { label: 'Accepted', tone: 'plain' },
  dispatched: { label: 'Dispatched', tone: 'ink' },
  received: { label: 'Received', tone: 'good' },
  todo: { label: 'To do', tone: 'warn' },
  in_progress: { label: 'In progress', tone: 'ink' },
  done: { label: 'Done', tone: 'good' },
  with_staff: { label: 'With staff', tone: 'warn' },
  deposited: { label: 'In bank', tone: 'good' },
};

export const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const s = STATUS_LABEL[status] || { label: status, tone: 'plain' as const };
  return <Badge tone={s.tone}>{s.label}</Badge>;
};

export const CATEGORY_LABEL: Record<string, string> = {
  labour: 'Godown labour',
  delivery: 'Delivery agent',
  sales: 'Salesperson',
  collection: 'Collection agent',
  banking: 'Banking',
  supervisor: 'Supervisor',
};

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');

export const Avatar: React.FC<{ name: string; size?: number }> = ({ name, size = 32 }) => (
  <span
    className="inline-flex items-center justify-center rounded-full bg-[var(--slate-soft)] text-[var(--slate)] font-semibold shrink-0"
    style={{ width: size, height: size, fontSize: size * 0.38 }}
    aria-hidden="true"
  >
    {initials(name)}
  </span>
);
