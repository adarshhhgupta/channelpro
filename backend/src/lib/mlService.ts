import { isVisit } from '../engines/workspace.sample';
import { CircuitBreaker } from './resilience';

/**
 * The optional Python service that uses a paid language model. Off unless ASSISTANT_KEY is set, capped
 * per day, and never used for visitors of the demo, so it can never cost money by accident.
 */
export const mlBreaker = new CircuitBreaker('assistant service', 3, 45_000);
const base = () => (process.env.ML_SERVICE_URL || (process.env.RENDER ? 'https://channelpro-ml.onrender.com' : 'http://localhost:8000')).replace(/\/+$/, '');
export const llmEnabled = () => Boolean(process.env.ASSISTANT_KEY?.trim());

export class UpstreamStatus extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}
export class LlmLimitError extends Error {}

let day = '';
let used = 0;
/** Counts one paid call. The count restarts with the server, so also set a spend limit with the provider. */
function spend(): void {
  const today = new Date().toISOString().slice(0, 10);
  if (day !== today) {
    day = today;
    used = 0;
  }
  if (used >= Number(process.env.LLM_DAILY_MAX ?? 100)) throw new LlmLimitError('Daily limit for paid AI answers reached');
  used += 1;
}

export const callMl = (tenantId: string, path: string, body: unknown): Promise<Response> => {
  if (!llmEnabled() || isVisit(tenantId)) return Promise.reject(new LlmLimitError('Paid AI is switched off'));
  return mlBreaker.run(async () => {
    spend();
    const res = await fetch(`${base()}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Service-Key': (process.env.ASSISTANT_KEY as string).trim() },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45_000),
    });
    if (res.status >= 500) throw new UpstreamStatus(res.status);
    return res;
  });
};
