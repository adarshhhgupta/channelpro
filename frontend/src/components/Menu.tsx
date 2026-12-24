import React, { useCallback, useEffect, useId, useRef, useState } from 'react';

/**
 * A button that opens a small list under it. It closes with Escape, with a press anywhere else, and when
 * something in it was chosen; the keyboard then returns to the button. The arrow keys move through the list.
 */
export const Menu: React.FC<{
  /** What the button says to a screen reader, if its content is only a picture. */
  label?: string;
  button: React.ReactNode;
  className?: string;
  side?: 'left' | 'right';
  children: (close: () => void) => React.ReactNode;
}> = ({ label, button, className = '', side = 'right', children }) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const close = useCallback(() => setOpen(false), []);
  const items = () => [...(box.current?.querySelectorAll<HTMLElement>('.menu-list :is(a, button):not(:disabled)') ?? [])];

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && open) {
      e.stopPropagation();
      setOpen(false);
      box.current?.querySelector('button')?.focus();
      return;
    }
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    if (!open) return setOpen(true);
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLElement);
    all[at < 0 ? (by > 0 ? 0 : all.length - 1) : (at + by + all.length) % all.length]?.focus();
  };
  return (
    <div ref={box} className={`menu is-${side}`} onKeyDown={onKey} onBlur={(e) => e.relatedTarget && !box.current?.contains(e.relatedTarget as Node) && setOpen(false)}>
      <button type="button" className={className} aria-label={label} title={label} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
        {button}
      </button>
      {open && (
        <div id={id} className="menu-list" onClick={(e) => (e.target as HTMLElement).closest('a, button:not([data-stay])') && setOpen(false)}>
          {children(close)}
        </div>
      )}
    </div>
  );
};
