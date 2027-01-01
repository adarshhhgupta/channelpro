import type { Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/monitoring', () => ({ captureError: vi.fn() }));
import { captureError } from '../lib/monitoring';
import { ConflictError, ForbiddenError, handleRouteError, InsufficientStockError, isTransientDbError, NotFoundError, ValidationError } from '../repositories/errors';

function answer(err: unknown) {
  const got = { status: 0, body: {} as { error?: string }, headers: {} as Record<string, string> };
  const res = {
    req: { path: '/x' },
    setHeader: (k: string, v: string) => void (got.headers[k] = v),
    status: (s: number) => ((got.status = s), res),
    json: (b: { error?: string }) => ((got.body = b), res),
  };
  handleRouteError(res as unknown as Response, err);
  return got;
}

describe('what a failed request answers', () => {
  beforeEach(() => void vi.mocked(captureError).mockClear());

  it('explains mistakes of the caller, without reporting them', () => {
    const errors = [new ValidationError('a'), new ForbiddenError('b'), new NotFoundError('c'), new ConflictError('d')];
    expect(errors.map((e) => [answer(e).status, answer(e).body.error])).toEqual([[400, 'a'], [403, 'b'], [404, 'c'], [409, 'd']]);
    expect(captureError).not.toHaveBeenCalled();
  });

  it('says how much stock is missing', () => {
    const got = answer(new InsufficientStockError('GC-SOAP-75G', 50, 12));
    expect(got.status).toBe(409);
    expect(got.body.error).toBe('Insufficient stock for SKU GC-SOAP-75G: requested 50, available 12');
  });

  it('asks to try again when the database is busy', () => {
    const got = answer(Object.assign(new Error('too many clients'), { code: '53300' }));
    expect([got.status, got.headers['Retry-After']]).toEqual([503, '5']);
  });

  it('reports everything else, and keeps the details from the caller', () => {
    const got = answer(new Error('password=secret at line 5'));
    expect([got.status, got.body]).toEqual([500, { error: 'Internal server error' }]);
    expect(captureError).toHaveBeenCalledTimes(1);
  });

  it('tells a lost connection from a real mistake', () => {
    expect([{ code: 'ECONNREFUSED' }, { code: '40P01' }, new Error('Connection terminated unexpectedly')].map(isTransientDbError)).toEqual([true, true, true]);
    expect([{ code: '23505' }, new Error('syntax error'), null, undefined].map(isTransientDbError)).toEqual([false, false, false, false]);
  });
});
