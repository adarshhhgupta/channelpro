import { apart } from '../lib/config';
import type { WsView } from '../workspace/engine';

/**
 * Who has logged in on this device, so that next time only the password or PIN is asked. Neither is ever
 * kept here, and anybody can take themselves off the list.
 */
export type Remembered = { name: string; company: string; does: string } & ({ kind: 'owner'; email: string } | { kind: 'pin'; code: string; phone: string });

const KEY = apart('channelpro-logins');
/** A shop's counter or a godown's phone is often used by several people. */
const MOST = 5;

const same = (a: Remembered, b: Remembered) =>
  a.kind === 'owner' ? b.kind === 'owner' && a.email === b.email : b.kind === 'pin' && a.code === b.code && a.phone === b.phone;

const save = (list: Remembered[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage blocked: next time they type it again */
  }
};

export const remembered = {
  /** The latest first. */
  list(): Remembered[] {
    try {
      const list = JSON.parse(localStorage.getItem(KEY) || '[]') as Remembered[];
      return Array.isArray(list) ? list.filter((r) => r && (r.kind === 'owner' ? r.email : r.kind === 'pin' && r.code && r.phone)) : [];
    } catch {
      return [];
    }
  },
  add(one: Remembered) {
    save([one, ...remembered.list().filter((r) => !same(r, one))].slice(0, MOST));
  },
  forget(one: Remembered): Remembered[] {
    save(remembered.list().filter((r) => !same(r, one)));
    return remembered.list();
  },
};

/** What to call somebody on this list. */
export function whoIs(view: WsView): Pick<Remembered, 'name' | 'company' | 'does'> {
  const { me, tenant } = view;
  const does =
    view.role === 'owner' ? 'Owner' : view.role === 'retailer' ? 'Retail shop' : view.role === 'manufacturer' ? 'Manufacturer' : view.staffCategories.find((c) => c.id === me.staffCategory)?.label ?? 'Staff';
  return { name: me.name, company: tenant.companyName, does };
}
