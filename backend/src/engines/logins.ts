/**
 * What a login has to look like. Pure rules without the rest of the workspace engine, so the login and
 * free-trial pages can use them and still be small downloads.
 */

/** The ten digits of an Indian mobile number however it was typed, or null when it is not one. */
export function phoneOf(raw: unknown): string | null {
  const digits = String(raw ?? '').replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}

export const emailOf = (raw: unknown): string => String(raw ?? '').trim().toLowerCase();
export const isEmail = (email: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);

const MAILS = ['gmail.com', 'yahoo.com', 'yahoo.co.in', 'yahoo.in', 'hotmail.com', 'outlook.com', 'outlook.in', 'live.com', 'icloud.com', 'rediffmail.com', 'proton.me'];
/** "ravi@gmial.com" was probably meant to be "ravi@gmail.com". Null when nothing looks wrong. */
export function likelyEmail(email: string): string | null {
  const [name, host, more] = emailOf(email).split('@');
  if (!name || !host || more !== undefined || MAILS.includes(host)) return null;
  const near = MAILS.find((m) => oneSlip(host, m));
  return near ? `${name}@${near}` : null;
}

/** One letter wrong, missing or too many, or two neighbours swapped. */
function oneSlip(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [restA, restB] = [a.slice(i), b.slice(i)];
  return restA.slice(1) === restB || restA === restB.slice(1) || restA.slice(1) === restB.slice(1) || (restA[0] === restB[1] && restA[1] === restB[0] && restA.slice(2) === restB.slice(2));
}

export const PASSWORD_RULES: { says: string; ok: (password: string) => boolean }[] = [
  { says: '8 characters', ok: (p) => p.length >= 8 },
  { says: 'a letter', ok: (p) => /[A-Za-z]/.test(p) },
  { says: 'a number', ok: (p) => /\d/.test(p) },
];
export const goodPassword = (password: string): boolean => PASSWORD_RULES.every((r) => r.ok(password));

/** For codes people copy from paper: no 0 or O, no 1, I or L. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const LENGTH = 12;

/** A new recovery code like "KX7M-2QHP-9TRD". `pick(n)` gives a random whole number below n. */
export function newRecoveryCode(pick: (n: number) => number): string {
  const s = Array.from({ length: LENGTH }, () => LETTERS[pick(LETTERS.length)]).join('');
  return s.replace(/(.{4})(?=.)/g, '$1-');
}
/** The letters of a recovery code however it was typed, or null when it cannot be one. */
export function recoveryOf(raw: unknown): string | null {
  const s = String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return s.length === LENGTH && [...s].every((c) => LETTERS.includes(c)) ? s : null;
}
