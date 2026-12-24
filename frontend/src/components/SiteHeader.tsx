import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Factory, LogIn, Menu as MenuIcon, Store, Truck, Warehouse, X } from 'lucide-react';
import { Link } from '../lib/address';
import { Logo } from './Logo';
import { Menu } from './Menu';
import { Key } from './Rise';
import { reducedMotion, useOnScroll, useScrolled } from './ScrollEffects';
import { ThemeToggle } from './ThemeToggle';

const LINKS = [['how', 'How it works'], ['roles', 'For your team'], ['compare', 'Why ChannelPro'], ['pricing', 'Pricing'], ['faq', 'FAQ']] as const;
/** The live demo, seen by the people of a distribution business. */
export const DEMOS = [
  ['/demo', 'Owner', 'Orders, stock, money and the 3D yard', Warehouse],
  ['/demo?as=delivery', 'Delivery agent', 'Today’s stops on the phone', Truck],
  ['/demo?as=retailer', 'Shop', 'Orders goods and sees its bills', Store],
  ['/demo?as=manufacturer', 'Manufacturer', 'Accepts and sends your orders', Factory],
] as const;

/** Which part of the page is in the middle of the screen. */
function useHere(): string {
  const [here, setHere] = useState('');
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const seen = new Set<string>();
    const watcher = new IntersectionObserver((entries) => {
      for (const e of entries) seen[e.isIntersecting ? 'add' : 'delete'](e.target.id);
      setHere(LINKS.map(([id]) => id).filter((id) => seen.has(id)).pop() ?? '');
    }, { rootMargin: '-45% 0px -54% 0px' });
    for (const [id] of LINKS) {
      const part = document.getElementById(id);
      if (part) watcher.observe(part);
    }
    return () => watcher.disconnect();
  }, []);
  return here;
}

/** The lower edge of the header is a road. A van drives along it while you read, and arrives at the end of the page. */
const ReadingRoad: React.FC = () => {
  const road = useRef<HTMLDivElement>(null);
  useOnScroll(() => {
    const most = document.documentElement.scrollHeight - window.innerHeight;
    road.current?.style.setProperty('--gone', String(most > 0 ? Math.min(1, Math.max(0, window.scrollY / most)) : 0));
  });
  return (
    <div ref={road} className="site-road" aria-hidden="true">
      <span className="site-road-gone" />
      <span className="site-van">
        <svg viewBox="0 0 34 17" width="34" height="17">
          <path d="M1 3h9v8H1z M11.5 1.5h9v9.5h-9z" fill="#C9A15C" stroke="currentColor" strokeWidth="1.2" />
          <path d="M22 4h6l4.5 4v4H22z" fill="#C9A15C" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M1 12h31.5" stroke="currentColor" strokeWidth="1.6" />
          <circle cx="8" cy="13.4" r="2.7" fill="var(--panel)" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="26" cy="13.4" r="2.7" fill="var(--panel)" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </span>
    </div>
  );
};

/** The top of the homepage. It lies on the page at first, and floats over it as soon as somebody scrolls. */
export const SiteHeader: React.FC<{ hasSession?: boolean }> = ({ hasSession }) => {
  const scrolled = useScrolled();
  const here = useHere();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = before;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const jump = (e: React.MouseEvent, id: string) => {
    const part = document.getElementById(id);
    if (!part) return;
    e.preventDefault();
    setOpen(false);
    document.body.style.overflow = '';
    window.scrollTo({ top: part.getBoundingClientRect().top + window.scrollY - 40, behavior: reducedMotion() ? 'auto' : 'smooth' });
  };
  const own = hasSession ? { href: '/app', text: 'Open my workspace' } : { href: '/login', text: 'Log in' };
  return (
    <header className={`site-head ${scrolled || open ? 'is-floating' : ''}`}>
      <div className="site-bar">
        <Link href="/" aria-label="ChannelPro, to the top" className="site-logo">
          <Logo size={36} />
        </Link>
        <nav className="site-links" aria-label="On this page">
          {LINKS.map(([id, label]) => (
            <a key={id} href={`#${id}`} onClick={(e) => jump(e, id)} className={here === id ? 'is-here' : ''} aria-current={here === id ? 'true' : undefined}>{label}</a>
          ))}
        </nav>
        <div className="site-doors">
          <span className="site-wide"><ThemeToggle compact /></span>
          <span className="site-wide">
            <Menu className="site-demo" button={<>Live demo <ChevronDown size={15} aria-hidden="true" /></>}>
              {() => (
                <>
                  <p className="menu-title">Look at the real app as</p>
                  {DEMOS.map(([href, name, text, Icon]) => (
                    <Link key={href} href={href} className="menu-item">
                      <span className="menu-icon"><Icon size={17} aria-hidden="true" /></span>
                      <span><b>{name}</b>{text}</span>
                    </Link>
                  ))}
                </>
              )}
            </Menu>
          </span>
          <Link href={own.href} className="site-login"><LogIn size={15} aria-hidden="true" /> {own.text}</Link>
          {!hasSession && <Key small tone="gold" href="/free-trial" className="site-trial">Start free trial</Key>}
          <button type="button" className="site-burger" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? 'Close menu' : 'Menu'}>
            {open ? <X size={21} aria-hidden="true" /> : <MenuIcon size={21} aria-hidden="true" />}
          </button>
        </div>
        <ReadingRoad />
      </div>
      {open && (
        <div className="site-sheet">
          <nav aria-label="Menu">
            {LINKS.map(([id, label]) => (
              <a key={id} href={`#${id}`} onClick={(e) => jump(e, id)}>{label}</a>
            ))}
          </nav>
          <p className="menu-title">Look at the live demo as</p>
          <div className="site-sheet-demos">
            {DEMOS.map(([href, name, , Icon]) => (
              <Link key={href} href={href} className="menu-item"><span className="menu-icon"><Icon size={17} aria-hidden="true" /></span><b>{name}</b></Link>
            ))}
          </div>
          <div className="site-sheet-doors">
            <Key href={own.href}>{own.text}</Key>
            {!hasSession && <Key tone="gold" href="/free-trial">Start free trial</Key>}
          </div>
          <ThemeToggle />
        </div>
      )}
    </header>
  );
};
