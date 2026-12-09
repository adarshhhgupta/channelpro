/**
 * Integer-paise monetary helpers to avoid IEEE-754 floating-point drift.
 * Postgres NUMERIC(12,2) values come back from `pg` as decimal strings.
 */

export function toPaise(value: string | number): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`Invalid monetary number: ${value}`);
    }
    return Math.round(value * 100);
  }

  const trimmed = value.trim();
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid monetary string: "${value}"`);
  }

  const sign = match[1] ? -1 : 1;
  const whole = parseInt(match[2], 10);
  const fracRaw = (match[3] || '').padEnd(2, '0');
  const frac = parseInt(fracRaw.slice(0, 2), 10);
  const extraDigit = fracRaw.length > 2 ? parseInt(fracRaw[2], 10) : 0;
  const roundedPaise = whole * 100 + frac + (extraDigit >= 5 ? 1 : 0);
  return sign * roundedPaise;
}

export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

export function toPgNumeric(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(Math.round(paise));
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${whole}.${frac}`;
}

export function formatRupees(paise: number): string {
  return fromPaise(paise).toLocaleString('en-IN');
}
