import { parentPort } from 'node:worker_threads';
import { JobName, JOBS } from './compute';

parentPort?.on('message', ({ id, job, input }: { id: number; job: JobName; input: never }) => {
  try {
    parentPort?.postMessage({ id, value: JOBS[job](input) });
  } catch (err) {
    parentPort?.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
});
