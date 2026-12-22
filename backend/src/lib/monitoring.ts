import { randomUUID } from 'node:crypto';
import { logger, requestContext } from './logger';

/**
 * Error reporting. Always logs; additionally sends to Sentry when SENTRY_DSN is set. Talks to
 * Sentry's envelope endpoint directly: the full SDK costs ~50 MB of RAM on a 512 MB instance.
 */
interface Dsn { url: string; key: string }

export function parseDsn(raw: string | undefined): Dsn | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const project = u.pathname.replace(/^\//, '');
    if (!u.username || !project) return null;
    return { url: `${u.protocol}//${u.host}/api/${project}/envelope/`, key: u.username };
  } catch {
    return null;
  }
}

const dsn = parseDsn(process.env.SENTRY_DSN);
// Token bucket: a crash loop must not flood the monitoring quota or our own network.
let tokens = 20;
let refilledAt = Date.now();
function takeToken(): boolean {
  const now = Date.now();
  tokens = Math.min(20, tokens + ((now - refilledAt) / 60_000) * 20);
  refilledAt = now;
  if (tokens < 1) return false;
  tokens -= 1;
  return true;
}

export function captureError(err: unknown, where: string, extra: Record<string, unknown> = {}): void {
  const e = err instanceof Error ? err : new Error(String(err));
  logger.error({ err: e, where, ...extra }, e.message);
  if (!dsn || !takeToken()) return;
  const event_id = randomUUID().replace(/-/g, '');
  const event = {
    event_id,
    timestamp: Date.now() / 1000,
    platform: 'node',
    level: 'error',
    release: process.env.RENDER_GIT_COMMIT,
    tags: { where, requestId: requestContext.getStore()?.requestId },
    extra,
    exception: { values: [{ type: e.name, value: e.message, stacktrace: { frames: frames(e.stack) } }] },
  };
  const body = `${JSON.stringify({ event_id, sent_at: new Date().toISOString() })}\n${JSON.stringify({ type: 'event' })}\n${JSON.stringify(event)}`;
  void fetch(dsn.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-sentry-envelope', 'X-Sentry-Auth': `Sentry sentry_version=7, sentry_client=channelpro/1.0, sentry_key=${dsn.key}` },
    body,
    signal: AbortSignal.timeout(5000),
  }).catch(() => undefined);
}

function frames(stack = '') {
  return stack
    .split('\n')
    .slice(1, 30)
    .map((l) => /at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/.exec(l.trim()))
    .filter((m): m is RegExpExecArray => Boolean(m))
    .map((m) => ({ function: m[1] || '?', filename: m[2], lineno: Number(m[3]), colno: Number(m[4]), in_app: !m[2].includes('node_modules') }))
    .reverse();
}
