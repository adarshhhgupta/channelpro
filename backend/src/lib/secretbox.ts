import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { getJwtSecret } from '../middleware/auth';

/**
 * AES-256-GCM encryption for the credentials distributors connect (Razorpay, WhatsApp).
 * `context` (tenant + provider) is authenticated, so a ciphertext copied to another tenant's row
 * will not decrypt.
 */
function key(): Buffer {
  const master = process.env.CREDENTIALS_KEY?.trim() || getJwtSecret();
  return Buffer.from(hkdfSync('sha256', master, 'channelpro', 'integration-credentials-v1', 32));
}

export function seal(value: unknown, context: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  c.setAAD(Buffer.from(context));
  const body = Buffer.concat([c.update(JSON.stringify(value), 'utf8'), c.final()]);
  return `v1.${Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url')}`;
}

export function open<T>(sealed: string, context: string): T {
  const raw = Buffer.from(sealed.replace(/^v1\./, ''), 'base64url');
  const d = createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12));
  d.setAAD(Buffer.from(context));
  d.setAuthTag(raw.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8')) as T;
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** Constant-time check of a hex HMAC-SHA256 signature over the raw request bytes. */
export function validHmac(raw: Buffer, secret: string, signature: string | undefined): boolean {
  if (!signature || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  return timingSafeEqual(createHmac('sha256', secret).update(raw).digest(), Buffer.from(signature, 'hex'));
}
