import type { Account, WsData } from '../engines/workspace.engine';
import { sampleCompany } from '../engines/workspace.sample';
import { activeWsStore } from '../repositories/workspace.store';
import { signWsToken } from '../services/workspace.service';

/** Saves a sample company as if it were a real distributor (in Postgres when there is one), with ids nobody else has. */
export async function saveSample() {
  const tag = `s${Math.random().toString(36).slice(2, 9)}`;
  const data: WsData = JSON.parse(JSON.stringify(sampleCompany(new Date().toISOString(), `tnt_${tag}`)).replace(/_demo_?/g, `_${tag}_`));
  data.tenant = { ...data.tenant, code: tag.toUpperCase(), isDemo: false };
  data.accounts = data.accounts.map((a) => (a.email ? { ...a, email: `${tag}@example.com` } : a));
  await activeWsStore.createWorkspace(data);
  const login = (who: (a: Account) => boolean) => signWsToken(data.accounts.find(who)!);
  return { id: data.tenant.id, owner: login((a) => a.role === 'owner'), driver: login((a) => a.staffCategory === 'delivery') };
}
