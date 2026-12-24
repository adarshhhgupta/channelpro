import React from 'react';

/**
 * The ChannelPro mark: one road bends into the roof, the wall and the floor of a godown, and makes a C. Its
 * crates are the ones in the 3D yard, and the road ends where the goods arrive. The same shapes are in
 * public/favicon.svg and docs/logo.
 */

const [GOLD, LIGHT, DARK] = ['#C9A15C', '#E0BE82', '#8D6C35'];
const WAY = 'L60 22.5 31.4 39.95A20.6 20.6 0 0 0 21.5 57.5V73.5A21 21 0 0 0 42.5 94.5H';
const PIN = 'M98 97L90.62 84.64A8.6 8.6 0 1 1 105.38 84.64Z';
/** What shows through the road: the page the logo stands on. */
const BACK = 'var(--logo-back, var(--paper))';

/** `x` and `y` are the upper left corner of its front, `k` the length of its edges. */
const Crate: React.FC<{ x: number; y: number; k?: number; tape?: boolean }> = ({ x, y, k = 17.6, tape }) => {
  const [dx, dy] = [k * 0.278, k * 0.216];
  return (
    <>
      <path fill={LIGHT} d={`M${x} ${y}l${dx} ${-dy}h${k}l${-dx} ${dy}z`} />
      <path fill={DARK} d={`M${x + k} ${y}l${dx} ${-dy}v${k}l${-dx} ${dy}z`} />
      <rect fill={GOLD} x={x} y={y} width={k} height={k} />
      {tape && <path fill={DARK} opacity={0.78} d={`M${x + k * 0.39} ${y}l${dx} ${-dy}h${k * 0.22}l${-dx} ${dy}v${k * 0.36}h${-k * 0.22}z`} />}
    </>
  );
};

/** The mark alone. The road takes the colour of the text around it; the smaller it is, the fewer details it has. */
export const LogoMark: React.FC<{ size?: number; className?: string }> = ({ size = 34, className = '' }) => {
  const [fine, tiny] = [size >= 40, size < 22];
  return (
    <svg viewBox="7 5 106 106" width={size} height={size} className={`flex-none ${className}`} aria-hidden="true">
      <path d={`M97.5 45.4${WAY}98`} fill="none" stroke="currentColor" strokeWidth={21} strokeLinejoin="round" />
      <circle cx={98} cy={94.5} r={10.5} fill="currentColor" />
      {fine && <path d={`M88.4 39.86${WAY}86.5`} fill="none" stroke={BACK} strokeWidth={2.5} strokeLinejoin="round" pathLength={181.4} strokeDasharray="8 6.45" />}
      {tiny ? (
        <>
          <Crate x={38.5} y={60} k={23} />
          <Crate x={63} y={60} k={23} />
        </>
      ) : (
        <>
          <Crate x={41.6} y={65.7} tape={fine} />
          <Crate x={60.2} y={65.7} tape={fine} />
          <Crate x={50.9} y={48.1} tape={fine} />
          <path d={PIN} fill={GOLD} stroke={BACK} strokeWidth={4.4} strokeLinejoin="round" paintOrder="stroke" />
          <circle cx={98} cy={80.23} r={3.6} fill="currentColor" />
        </>
      )}
    </svg>
  );
};

/** The mark with the name beside it. */
export const Logo: React.FC<{ size?: number; className?: string }> = ({ size = 34, className = '' }) => (
  <span className={`inline-flex items-center gap-2.5 ${className}`}>
    <LogoMark size={size} />
    <span className="display font-bold leading-none" style={{ fontSize: size * 0.56, letterSpacing: '-0.02em' }}>
      Channel<span className="font-medium">Pro</span>
    </span>
  </span>
);
