import type { Server } from 'node:http';
import { runMigrations } from './db/migrate';
import { reconcileAll } from './integrations/service';
import { logger } from './lib/logger';
import { captureError } from './lib/monitoring';
import { closePool, hasDatabaseUrl } from './lib/pg';
import { sleep } from './lib/resilience';
import { activeOps } from './ops/ops.store';
import { startOutbox, stopOutbox } from './ops/outbox';
import { activeStore } from './repositories/store';
import { ensureDemoWorkspace } from './services/workspace.demo';
import { closeReadonlyPool } from './textsql/runner';

/** Ready once the database is reachable and its tables are up to date. Tests import the app directly. */
export const startup: { ready: boolean; error: string | null; readyAfterSec: number | null } = { ready: Boolean(process.env.VITEST), error: null, readyAfterSec: null };

let probe: { at: number; result: Promise<{ ok: boolean; error?: string }> } | null = null;
/** Health of the database, asked at most every 5 seconds and never waited on for more than 4. */
export function probeStore(): Promise<{ ok: boolean; error?: string }> {
  if (!probe || Date.now() - probe.at > 5000) {
    const check = activeStore.healthCheck().then((h) => ({ ok: h.ok, error: h.error })).catch((e) => ({ ok: false, error: String(e) }));
    probe = { at: Date.now(), result: Promise.race([check, sleep(4000).then(() => ({ ok: false, error: 'timeout' }))]) };
  }
  return probe.result;
}

/** Brings the database up to date, retrying while it is unreachable. */
export async function startUp(): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      if (hasDatabaseUrl() && process.env.AUTO_MIGRATE !== 'false') await runMigrations();
      startup.ready = true;
      startup.readyAfterSec = Math.round(process.uptime() * 10) / 10;
      startup.error = null;
      break;
    } catch (err) {
      startup.error = 'database not ready';
      captureError(err, 'startup', { attempt });
      await sleep(Math.min(30_000, 2000 * 2 ** attempt));
    }
  }
  logger.info({ afterSec: startup.readyAfterSec }, 'ready');
  ensureDemoWorkspace().catch((err) => captureError(err, 'demo-workspace'));
  startOutbox();
  every(30 * 60_000, 30 * 60_000, 'demo-workspace', ensureDemoWorkspace); // a new day needs a new "today"
  every(10 * 60_000, 30_000, 'reconcile-payments', reconcileAll);
  every(6 * 3_600_000, 5 * 60_000, 'cleanup', () => activeOps.cleanup());
}

/** Repeats a job, never overlapping itself, and never lets its failure escape. */
function every(ms: number, firstAfter: number, name: string, job: () => Promise<unknown>): void {
  const run = () => {
    job()
      .catch((err) => captureError(err, name))
      .finally(() => setTimeout(run, ms).unref());
  };
  setTimeout(run, firstAfter).unref();
}

export function runLifecycle(server: Server): void {
  let stopping = false;
  const stop = async (why: string, code: number) => {
    if (stopping) return;
    stopping = true;
    logger.info({ why }, 'shutting down');
    // Give requests in flight a chance, but never hang: Render kills us after 30 seconds anyway.
    setTimeout(() => process.exit(code), 15_000).unref();
    stopOutbox();
    server.closeIdleConnections();
    await new Promise<void>((r) => server.close(() => r()));
    await Promise.allSettled([closePool(), closeReadonlyPool()]);
    process.exit(code);
  };
  process.on('SIGTERM', () => void stop('SIGTERM', 0));
  process.on('SIGINT', () => void stop('SIGINT', 0));
  // A forgotten await is a bug to report, not a reason to disconnect everyone.
  process.on('unhandledRejection', (err) => captureError(err, 'unhandledRejection'));
  // After an uncaught exception the state may be corrupt: finish open requests, then restart clean.
  process.on('uncaughtException', (err) => {
    captureError(err, 'uncaughtException');
    void stop('uncaughtException', 1);
  });
}
