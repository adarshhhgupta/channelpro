import type { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserRecord } from '../db';
import { getJwtSecret, requireAuth, requireRole, signAuthToken } from '../middleware/auth';

const user = { id: 'u1', role: 'retailer', email: 'shop@example.com', retailerId: 'ret_01' } as UserRecord;

function visit(authorization?: string) {
  const req = { headers: { authorization } } as Request;
  const got = { status: 0, passed: false, req };
  const res = { status: (s: number) => ((got.status = s), res), json: () => res };
  requireAuth(req, res as unknown as Response, () => void (got.passed = true));
  return got;
}

describe('tokens of the first version', () => {
  beforeEach(() => void vi.stubEnv('JWT_SECRET', 'only-for-this-test'));
  afterEach(() => void vi.unstubAllEnvs());

  it('lets a signed token in and knows who it is', () => {
    const got = visit(`Bearer ${signAuthToken(user)}`);
    expect(got.passed).toBe(true);
    expect(got.req.user).toMatchObject({ id: 'u1', role: 'retailer', retailerId: 'ret_01' });
  });

  it('refuses a missing, broken, foreign or expired token', () => {
    const foreign = jwt.sign({ id: 'u1', role: 'distributor' }, 'another-secret');
    const expired = jwt.sign({ id: 'u1', role: 'distributor' }, 'only-for-this-test', { expiresIn: -10 });
    const unsigned = jwt.sign({ id: 'u1', role: 'distributor' }, '', { algorithm: 'none' });
    for (const header of [undefined, '', 'Bearer ', 'Basic abc', 'Bearer nonsense', ...[foreign, expired, unsigned].map((t) => `Bearer ${t}`)]) {
      const got = visit(header);
      expect([got.status, got.passed], String(header)).toEqual([401, false]);
    }
  });

  it('refuses the token of a workspace', () => {
    expect(visit(`Bearer ${jwt.sign({ id: 'u1', role: 'distributor', ws: 1 }, 'only-for-this-test')}`).status).toBe(401);
  });

  it('checks the role', () => {
    const ask = (role?: string) => {
      let status = 200;
      const res = { status: (s: number) => ((status = s), res), json: () => res };
      requireRole('distributor')({ user: role && { role } } as unknown as Request, res as unknown as Response, () => undefined);
      return status;
    };
    expect([ask('distributor'), ask('retailer'), ask()]).toEqual([200, 403, 401]);
  });

  it('does not start with a known secret in production', () => {
    vi.stubEnv('JWT_SECRET', ' ');
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => getJwtSecret()).toThrow(/must be configured/);
  });
});
