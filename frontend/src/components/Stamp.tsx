import React from 'react';

export type StampTone = 'good' | 'info' | 'warn' | 'bad' | 'gold';

/**
 * The rubber stamp every distributor's counter has. It marks things that really happened: approved,
 * delivered, paid. `landing` plays the thump once; without it the stamp is simply on the paper.
 */
export const Stamp: React.FC<{ tone?: StampTone; landing?: boolean; size?: number | string; className?: string; children: string }> = ({
  tone = 'good',
  landing = false,
  size = 20,
  className = '',
  children,
}) => (
  <span className={`stamp stamp-${tone} ${landing ? 'is-landing' : ''} ${className}`} style={{ fontSize: size }}>
    {children}
  </span>
);
