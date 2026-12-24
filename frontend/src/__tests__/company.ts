import type { OwnerView } from '../workspace/api';
import { type Account, applyWsChanges, emptyWsData, runWsCommand, type Tenant, viewFor, type WsCommand } from '../workspace/engine';

/** A small company for the tests, run by the app's own rules. `o` is its owner. Every command happens a second after the last one. */
export function openCompany(from = '2026-12-24T06:00:00.000Z', { companyName = 'Test Traders' } = {}) {
  const tenant: Tenant = { id: 't', code: 'TEST-1', companyName, ownerName: 'Owner', phone: '9876500000', city: 'Mysuru', state: '', gstin: null, plan: 'growth', status: 'active', trialEndsAt: '2030-01-01', isDemo: false, createdAt: from };
  const owner: Account = { id: 'o', tenantId: 't', role: 'owner', name: 'Owner', email: 'o@x.in', phone: null, secretHash: '', staffCategory: null, refId: null, active: true, createdAt: from };
  let data = emptyWsData(tenant, owner);
  let [made, done] = [0, 0];
  const now = () => new Date(Date.parse(from) + done * 1000).toISOString();
  const person = (id: string) => data.accounts.find((a) => a.id === id)!;
  return {
    get data() {
      return data;
    },
    /** Does something as one of the people. Throws what the rules say against it. */
    act(name: WsCommand, input: object, who = 'o'): any {
      done++;
      const r = runWsCommand(name, data, { now: now(), actor: person(who), newId: (p) => `${p}${++made}`, hashSecret: () => 'h', newPin: () => '123456' }, input);
      data = applyWsChanges(data, r.changes);
      return r.result;
    },
    see: (who = 'o') => viewFor(data, person(who), now()),
    owner: () => viewFor(data, person('o'), now()) as OwnerView,
  };
}
