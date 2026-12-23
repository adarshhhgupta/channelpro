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

/** Thin gold reading-progress bar plus a "scrolled" flag for the nav. */
export function useScrollProgress(): { progress: number; scrolled: boolean } {
  const [progress, setProgress] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);
      setScrolled(window.scrollY > 8);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return { progress, scrolled };
}

export const ScrollProgressBar: React.FC<{ progress: number }> = ({ progress }) => (
  <div className="scroll-progress" aria-hidden="true">
    <div className="scroll-progress-fill" style={{ transform: `scaleX(${progress})` }} />
  </div>
);
