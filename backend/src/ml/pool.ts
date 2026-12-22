import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { logger } from '../lib/logger';
import { LruCache } from '../lib/resilience';
import { sha256 } from '../lib/secretbox';
import { AppError } from '../repositories/errors';
import { JobName, JOBS } from './compute';

/**
 * Runs heavy maths on one worker thread. If a job runs away or uses too much memory only the worker
 * dies: that request gets an error, a new worker starts, and the server never notices.
 */
const FILE = path.join(__dirname, 'compute.worker.js');
const available = fs.existsSync(FILE); // Only the compiled build has it; tests run the job inline.
const TIMEOUT_MS = 45_000;
const MAX_QUEUE = 20;

type Out<J extends JobName> = ReturnType<(typeof JOBS)[J]>;
interface Pending { id: number; job: JobName; input: unknown; resolve: (v: any) => void; reject: (e: unknown) => void }

let worker: Worker | null = null;
let current: (Pending & { timer: NodeJS.Timeout }) | null = null;
const queue: Pending[] = [];
let nextId = 1;

function fail(reason: string) {
  const w = worker;
  worker = null;
  w?.removeAllListeners();
  w?.on('error', () => undefined);
  void w?.terminate();
  if (current) {
    clearTimeout(current.timer);
    logger.error({ job: current.job, reason }, 'calculation stopped');
    current.reject(new AppError(503, 'That calculation could not be finished. Please try again.'));
    current = null;
  }
  next();
}
function start(): Worker {
  const w = new Worker(FILE, { resourceLimits: { maxOldGenerationSizeMb: 160 } });
  w.on('message', (m: { id: number; value?: unknown; error?: string }) => {
    if (!current || current.id !== m.id) return;
    clearTimeout(current.timer);
    const done = current;
    current = null;
    if (m.error) {
      logger.error({ job: done.job, error: m.error }, 'calculation failed');
      done.reject(new AppError(500, 'That calculation failed. Our team has been told.'));
    } else done.resolve(m.value);
    next();
  });
  w.on('error', (e) => fail(e.message));
  w.on('exit', (code) => fail(`exit ${code}`));
  w.unref();
  return w;
}
function next() {
  if (current || !queue.length) return;
  const p = queue.shift() as Pending;
  worker = worker || start();
  current = { ...p, timer: setTimeout(() => fail('timeout'), TIMEOUT_MS) };
  worker.postMessage({ id: p.id, job: p.job, input: p.input });
}

const cache = new LruCache<Promise<unknown>>(60, 30 * 60_000);

/** The same question about unchanged data is answered from memory; simultaneous askers share one run. */
export function compute<J extends JobName>(job: J, input: Parameters<(typeof JOBS)[J]>[0]): Promise<Out<J>> {
  const key = `${job}:${sha256(JSON.stringify(input))}`;
  const hit = cache.get(key);
  if (hit) return hit as Promise<Out<J>>;
  const run = !available
    ? Promise.resolve().then(() => JOBS[job](input as never))
    : new Promise<unknown>((resolve, reject) => {
        if (queue.length >= MAX_QUEUE) return reject(new AppError(503, 'The server is busy with other calculations. Please try again shortly.'));
        queue.push({ id: nextId++, job, input, resolve, reject });
        next();
      });
  cache.set(key, run);
  run.catch(() => cache.delete(key)); // never remember a failure
  return run as Promise<Out<J>>;
}
