import { isWsCommand } from '../engines/workspace.engine';
import { type DemoVisit, playStep, SAMPLE_OWNER, sampleCompany, visitCompany } from '../engines/workspace.sample';
import { TakeTurns } from '../lib/resilience';
import { auditOf, describeChanges } from '../ops/audit';
import { MemoryOpsStore } from '../ops/ops.store';
import { ValidationError } from '../repositories/errors';
import { demos, MemoryWsStore } from '../repositories/workspace.store';
import { signWsToken } from './workspace.service';

const MAX_STEPS = 3000;
const DAY = 86_400_000;
const turns = new TakeTurns();

/**
 * The live demo runs in the visitor's browser. For the few pages that need a server (forecast, risk, routes,
 * questions, history) the browser sends what the visitor did, and the same sample company is brought to the
 * same point here. Answers with a login for its owner. Sending the visit again plays only what is new.
 */
export async function openVisit(input: unknown): Promise<{ token: string }> {
  const { id, from, steps } = (input || {}) as Partial<DemoVisit>;
  if (typeof id !== 'string' || !/^[a-z0-9]{10,40}$/.test(id)) throw new ValidationError('This demo has no name');
  const age = Date.now() - Date.parse(String(from));
  if (typeof from !== 'string' || !(age > -DAY && age < 2 * DAY)) throw new ValidationError('This demo is from another day. Please start it over.');
  if (!Array.isArray(steps) || steps.length > MAX_STEPS) throw new ValidationError('So much has happened in this demo that it no longer fits. Please start it over.');

  const tenantId = visitCompany(id);
  return turns.run(tenantId, async () => {
    let visit = demos.get(tenantId);
    if (!visit) {
      visit = { store: new MemoryWsStore(new MemoryOpsStore()), played: 0 };
      await visit.store.createWorkspace(sampleCompany(new Date(from).toISOString(), tenantId));
    }
    demos.set(tenantId, visit); // counts as used
    for (; visit.played < steps.length; visit.played++) {
      const [n, step] = [visit.played, steps[visit.played]];
      try {
        if (!isWsCommand(String(step?.name)) || !(Math.abs(Date.parse(step.at) - Date.now()) < 3 * DAY)) continue;
        await visit.store.transact(tenantId, (data) => {
          const { result, changes, actor } = playStep(data, step, n);
          const changed = step.name === 'readNotifications' ? [] : describeChanges(data, changes);
          return { changes, value: result, audit: changed.length ? auditOf(actor, step.at, step.name, { changes: changed }) : undefined };
        });
      } catch {
        /* what the rules refuse did not happen in the browser either */
      }
    }
    const owner = await visit.store.getAccount(SAMPLE_OWNER);
    return { token: signWsToken(owner!, '1d') };
  });
}
