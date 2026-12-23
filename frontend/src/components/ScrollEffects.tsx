import React, { useEffect, useRef, useState } from 'react';

export function reducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return true;
  }
}

/**
 * Fades and lifts its children into place the first time they scroll into view.
 * Content is fully visible without JavaScript or with reduced motion.
 */
export const Reveal: React.FC<{
  children: React.ReactNode;
  delay?: number;
  className?: string;
  as?: 'div' | 'li' | 'section';
}> = ({ children, delay = 0, className = '', as = 'div' }) => {
  const ref = useRef<HTMLElement>(null);
  const [state, setState] = useState<'static' | 'hidden' | 'shown'>('static');

  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion() || typeof IntersectionObserver === 'undefined') return;
    // Already on screen at load: show immediately (no flash for above-the-fold content).
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.92) {
      setState('hidden');
      const t = window.setTimeout(() => setState('shown'), 30 + delay);
      return () => window.clearTimeout(t);
    }
    setState('hidden');
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) {
            window.setTimeout(() => setState('shown'), delay);
            io.disconnect();
          }
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.12 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [delay]);

  const Tag = as as React.ElementType;
  const cls = state === 'static' ? '' : state === 'hidden' ? 'reveal' : 'reveal is-shown';
  return (
    <Tag ref={ref} className={`${cls} ${className}`.trim()}>
      {children}
    </Tag>
  );
};

/** Runs once per frame at most while the page scrolls or changes size, and once at the start. */
function useOnScroll(update: () => void) {
  const latest = useRef(update);
  latest.current = update;
  useEffect(() => {
    let raf = 0;
    const run = () => {
      raf = 0;
      latest.current();
    };
    const later = () => {
      if (!raf) raf = requestAnimationFrame(run);
    };
    run();
    window.addEventListener('scroll', later, { passive: true });
    window.addEventListener('resize', later);
    return () => {
      window.removeEventListener('scroll', later);
      window.removeEventListener('resize', later);
      cancelAnimationFrame(raf);
    };
  }, []);
}

/** True once the page has moved a little, so the navigation can stand out from it. */
export function useScrolled(): boolean {
  const [scrolled, setScrolled] = useState(false);
  useOnScroll(() => setScrolled(window.scrollY > 8));
  return scrolled;
}

/** Thin gold reading-progress bar. It moves by itself: scrolling must not re-render the page. */
export const ScrollProgressBar: React.FC = () => {
  const fill = useRef<HTMLDivElement>(null);
  useOnScroll(() => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if (fill.current) fill.current.style.transform = `scaleX(${max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0})`;
  });
  return (
    <div className="scroll-progress" aria-hidden="true">
      <div ref={fill} className="scroll-progress-fill" style={{ transform: 'scaleX(0)' }} />
    </div>
  );
};
