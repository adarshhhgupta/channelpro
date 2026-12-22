import { CircuitBreaker } from '../lib/resilience';

export class UpstreamError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
  /** A 4xx means our request is wrong; only 429 and 5xx are worth retrying. */
  get retryable() {
    return this.status === 0 || this.status === 429 || this.status >= 500;
  }
}

/** JSON over HTTP with a deadline, behind a circuit breaker that only counts the provider's faults. */
export async function httpJson<T>(breaker: CircuitBreaker, url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const out = await breaker.run(async () => {
    let res: Response;
    try {
      res = await fetch(url, { ...init, signal: AbortSignal.timeout(init.timeoutMs ?? 15_000) });
    } catch (err) {
      throw new UpstreamError(0, err instanceof Error ? err.message : 'network error');
    }
    const body = (await res.json().catch(() => ({}))) as any;
    const message = body?.error?.description || body?.error?.message || `HTTP ${res.status}`;
    if (res.status === 429 || res.status >= 500) throw new UpstreamError(res.status, message);
    return res.ok ? { ok: true as const, body } : { ok: false as const, status: res.status, message };
  });
  if (!out.ok) throw new UpstreamError(out.status, out.message);
  return out.body as T;
}
