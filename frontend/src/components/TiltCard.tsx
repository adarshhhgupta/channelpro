import React, { useCallback, useRef } from 'react';

interface Props extends React.HTMLAttributes<HTMLDivElement> {
  /** Maximum tilt in degrees (kept small on purpose). */
  max?: number;
  children: React.ReactNode;
}

function motionAllowed(): boolean {
  try {
    return (
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches
    );
  } catch {
    return false;
  }
}

/**
 * A card that tilts gently toward the pointer with a soft light sheen.
 * Mouse-only: touch devices and reduced-motion users get a static card.
 */
export const TiltCard: React.FC<Props> = ({ max = 5, className = '', children, ...rest }) => {
  const ref = useRef<HTMLDivElement>(null);
  const frame = useRef<number | null>(null);

  const onMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const el = ref.current;
      if (!el || !motionAllowed()) return;
      const rect = el.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      if (frame.current) cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        el.style.setProperty('--tilt-y', `${((px - 0.5) * 2 * max).toFixed(2)}deg`);
        el.style.setProperty('--tilt-x', `${((0.5 - py) * 2 * max).toFixed(2)}deg`);
        el.style.setProperty('--sheen-x', `${(px * 100).toFixed(1)}%`);
        el.style.setProperty('--sheen-y', `${(py * 100).toFixed(1)}%`);
        el.classList.add('is-tilting');
      });
    },
    [max]
  );

  const onLeave = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    if (frame.current) cancelAnimationFrame(frame.current);
    el.style.setProperty('--tilt-x', '0deg');
    el.style.setProperty('--tilt-y', '0deg');
    el.classList.remove('is-tilting');
  }, []);

  return (
    <div className="tilt-scene h-full">
      <div ref={ref} onMouseMove={onMove} onMouseLeave={onLeave} className={`tilt-card ${className}`} {...rest}>
        {children}
        <span className="tilt-sheen" aria-hidden="true" />
      </div>
    </div>
  );
};
