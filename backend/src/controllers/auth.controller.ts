import bcrypt from 'bcryptjs';
import { Request, Response } from 'express';
import type { UserRecord, UserRole } from '../db';
import { signAuthToken } from '../middleware/auth';
import { handleRouteError } from '../repositories/errors';
import { activeStore } from '../repositories/store';

const VALID_ROLES: UserRole[] = ['distributor', 'retailer', 'warehouse_staff', 'manufacturer'];

function toPublicUser(user: UserRecord) {
  return {
    id: user.id,
    name: user.name,
    role: user.role,
    email: user.email,
    ...(user.retailerId ? { retailerId: user.retailerId } : {}),
    ...(user.manufacturerId ? { manufacturerId: user.manufacturerId } : {}),
    isDemo: user.isDemo,
  };
}

export const login = async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = await activeStore.findUserByEmail(email);
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = signAuthToken(user);
    return res.json({
      token,
      user: toPublicUser(user),
    });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const demoLogin = async (req: Request, res: Response) => {
  try {
    const { role } = req.body || {};
    if (!VALID_ROLES.includes(role)) {
      return res.status(400).json({
        error: `Invalid role. Expected one of: ${VALID_ROLES.join(', ')}`,
      });
    }

    const demoUser = await activeStore.findDemoUserByRole(role);
    if (!demoUser || !demoUser.isDemo) {
      return res.status(404).json({ error: `No demo account configured for role '${role}'` });
    }

    const token = signAuthToken(demoUser);
    return res.json({
      token,
      user: toPublicUser(demoUser),
    });
  } catch (err) {
    return handleRouteError(res, err);
  }
};
