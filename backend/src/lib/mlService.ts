import { CircuitBreaker } from './resilience';

/** The optional Python service (language-model features). It sleeps when idle, so failure is normal. */
export const mlBreaker = new CircuitBreaker('assistant service', 3, 45_000);
const base = () => (process.env.ML_SERVICE_URL || 'http://localhost:8000').replace(/\/+$/, '');

export const callMl = (path: string, body: unknown): Promise<Response> =>
  mlBreaker.run(async () => {
    const res = await fetch(`${base()}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(45_000) });
    if (res.status >= 500) throw new UpstreamStatus(res.status);
    return res;
  });
export class UpstreamStatus extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}
