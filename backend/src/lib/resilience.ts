import { logger } from './logger';

/** Exponential backoff with full jitter: spreads retries out so clients don't stampede together. */
export function backoffMs(attempt: number, baseMs = 500, capMs = 3_600_000, random: () => number = Math.random): number {
  return Math.floor(random() * Math.min(capMs, baseMs * 2 ** Math.min(attempt, 30)));
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function retry<T>(fn: () => Promise<T>, opts: { attempts: number; baseMs?: number; retryable?: (e: unknown) => boolean }): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i + 1 >= opts.attempts || (opts.retryable && !opts.retryable(err))) throw err;
      await sleep(backoffMs(i, opts.baseMs ?? 200, 5000));
    }
  }
}

export class CircuitOpenError extends Error {
  constructor(name: string) {
    super(`${name} is temporarily unavailable`);
    this.name = 'CircuitOpenError';
  }
}

/**
 * Circuit breaker. After `threshold` consecutive failures calls fail at once instead of tying up
 * requests on a dead dependency; after `coolMs` a single probe is let through to test recovery.
 */
export class CircuitBreaker {
  private failures = 0;
  private openedAt = 0;
  private probing = false;

  constructor(readonly name: string, private threshold = 4, private coolMs = 30_000, private now: () => number = Date.now) {}

  get state(): 'closed' | 'open' | 'half-open' {
    if (this.failures < this.threshold) return 'closed';
    return this.now() - this.openedAt >= this.coolMs ? 'half-open' : 'open';
  }

  async run<T>(fn: () => Promise<T>): Promise<T> {
    const s = this.state;
    if (s === 'open' || (s === 'half-open' && this.probing)) throw new CircuitOpenError(this.name);
    this.probing = s === 'half-open';
    try {
      const v = await fn();
      this.failures = 0;
      return v;
    } catch (err) {
      this.failures += 1;
      if (this.failures >= this.threshold) {
        this.openedAt = this.now();
        logger.warn({ circuit: this.name, failures: this.failures }, 'circuit opened');
      }
      throw err;
    } finally {
      this.probing = false;
    }
  }
}

/** Bounded LRU cache with expiry (a Map keeps insertion order, so the first key is the oldest). */
export class LruCache<V> {
  private map = new Map<string, { v: V; exp: number }>();
  constructor(private max: number, private ttlMs: number, private now: () => number = Date.now) {}
  get(k: string): V | undefined {
    const e = this.map.get(k);
    if (!e) return undefined;
    this.map.delete(k);
    if (e.exp < this.now()) return undefined;
    this.map.set(k, e);
    return e.v;
  }
  set(k: string, v: V): void {
    this.map.delete(k);
    this.map.set(k, { v, exp: this.now() + this.ttlMs });
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value as string);
  }
  delete(k: string): void {
    this.map.delete(k);
  }
  get size() {
    return this.map.size;
  }
}
