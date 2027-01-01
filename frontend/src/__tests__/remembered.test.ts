import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { remembered, type Remembered } from '../enter/remembered';

const owner = (email: string): Remembered => ({ kind: 'owner', email, name: 'Asha', company: 'Kaveri', does: 'Owner' });
const staff = (phone: string, code = 'KAV123'): Remembered => ({ kind: 'pin', code, phone, name: 'Ravi', company: 'Kaveri', does: 'Delivery agent' });
const key = () => localStorage.key(0)!;

describe('who has logged in on this device', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('keeps the latest first, and nobody twice', () => {
    remembered.add(owner('a@example.com'));
    remembered.add(staff('9845012345'));
    remembered.add(owner('a@example.com'));
    expect(remembered.list().map((r) => r.kind)).toEqual(['owner', 'pin']);
  });

  it('the same phone in two companies is two logins', () => {
    remembered.add(staff('9845012345', 'KAV123'));
    remembered.add(staff('9845012345', 'SHR456'));
    expect(remembered.list()).toHaveLength(2);
  });

  it('remembers five at most', () => {
    for (let i = 1; i <= 7; i++) remembered.add(owner(`${i}@example.com`));
    expect(remembered.list().map((r) => r.kind === 'owner' && r.email[0])).toEqual(['7', '6', '5', '4', '3']);
  });

  it('forgets only the one who asked', () => {
    remembered.add(owner('a@example.com'));
    remembered.add(owner('b@example.com'));
    expect(remembered.forget(owner('b@example.com'))).toEqual([owner('a@example.com')]);
  });

  it('survives damaged storage', () => {
    remembered.add(owner('a@example.com'));
    const k = key();
    for (const bad of ['{not json', '{}', 'null', '[null, {"kind":"owner"}, {"kind":"pin","code":"X"}]']) {
      localStorage.setItem(k, bad);
      expect(remembered.list(), bad).toEqual([]);
    }
  });

  it('survives a browser that blocks storage', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => remembered.add(owner('a@example.com'))).not.toThrow();
  });
});
