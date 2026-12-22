import { logger } from '../lib/logger';
import { captureError } from '../lib/monitoring';
import { backoffMs } from '../lib/resilience';
import { activeOps, OpsStore, OutboxJob } from './ops.store';

export type JobHandler = (job: OutboxJob) => Promise<void>;
/** Throw this when retrying cannot help (bad number, revoked key). */
export class PermanentError extends Error {}

const handlers = new Map<string, JobHandler>();
export const onTopic = (topic: string, h: JobHandler) => void handlers.set(topic, h);

const MAX_ATTEMPTS = 8;

/** Runs every due job once. Delivery is at-least-once, so handlers must tolerate a repeat. */
export async function drainOutbox(store: OpsStore = activeOps): Promise<number> {
  const jobs = await store.claim(10);
  await Promise.all(
    jobs.map(async (job) => {
      try {
        const h = handlers.get(job.topic);
        if (!h) throw new PermanentError(`No handler for ${job.topic}`);
        await h(job);
        await store.finish(job.id);
      } catch (err) {
        const dead = err instanceof PermanentError || job.attempts >= MAX_ATTEMPTS;
        const msg = err instanceof Error ? err.message : String(err);
        if (dead) captureError(err, 'outbox', { job: job.id, topic: job.topic, attempts: job.attempts });
        else logger.warn({ job: job.id, topic: job.topic, attempts: job.attempts, msg }, 'job failed, will retry');
        await store.postpone(job.id, backoffMs(job.attempts, 5000), msg, dead);
      }
    })
  );
  return jobs.length;
}

let timer: NodeJS.Timeout | null = null;
let running = false;
let stopped = true;

async function tick(): Promise<void> {
  if (running || stopped) return;
  running = true;
  let delay = 20_000;
  try {
    if ((await drainOutbox()) > 0) delay = 500;
  } catch (err) {
    logger.warn({ err }, 'outbox poll failed');
    delay = 60_000;
  } finally {
    running = false;
    schedule(delay);
  }
}
function schedule(ms: number): void {
  if (stopped) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void tick(), ms);
  timer.unref();
}
export const startOutbox = () => {
  stopped = false;
  schedule(1000);
};
export const stopOutbox = () => {
  stopped = true;
  if (timer) clearTimeout(timer);
};
/** Call after committing new jobs so they go out now rather than at the next poll. */
export const kickOutbox = () => schedule(50);
