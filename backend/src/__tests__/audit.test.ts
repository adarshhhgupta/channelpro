import { describe, expect, it } from 'vitest';
import { type AuditEntry, type AuditInput, canonical, chain, firstBroken, GENESIS } from '../ops/audit';

const entry = (action: string): AuditInput => ({ at: '2026-12-24T06:00:00.000Z', actorId: 'a1', actorName: 'Asha', actorRole: 'owner', action, detail: { b: 1, a: [null, 'x'] } });
const history = (...actions: string[]) => actions.reduce<AuditEntry[]>((all, a) => [...all, chain('t1', all.at(-1) ?? null, entry(a))], []);

describe('the chain of the audit log', () => {
  it('writes the same text whatever the order of the keys', () => {
    expect(canonical({ b: 1, a: { d: 2, c: 3 } })).toBe(canonical({ a: { c: 3, d: 2 }, b: 1 }));
    expect(canonical({ a: undefined, b: [undefined, 1] })).toBe('{"b":[null,1]}');
    expect(canonical([1, 2])).not.toBe(canonical([2, 1]));
  });

  it('links every entry to the one before', () => {
    const [one, two] = history('createOrder', 'approveOrder');
    expect([one.seq, one.prevHash, two.seq, two.prevHash]).toEqual([1, GENESIS, 2, one.hash]);
    expect(firstBroken([one, two])).toBeNull();
    expect(firstBroken([])).toBeNull();
  });

  it('finds an entry that was changed, removed or moved', () => {
    const all = history('a', 'b', 'c', 'd');
    expect(firstBroken(all.map((e) => (e.seq === 2 ? { ...e, actorName: 'Somebody else' } : e)))).toBe(2);
    expect(firstBroken(all.filter((e) => e.seq !== 2))).toBe(3);
    expect(firstBroken([all[1], all[0], all[2], all[3]])).toBe(2);
  });

  it('an entry of another distributor does not fit', () => {
    expect(firstBroken(history('a').map((e) => ({ ...e, tenantId: 't2' })))).toBe(1);
  });

  it('can check from the middle', () => {
    const all = history('a', 'b', 'c');
    expect(firstBroken(all.slice(1), all[0])).toBeNull();
  });
});
