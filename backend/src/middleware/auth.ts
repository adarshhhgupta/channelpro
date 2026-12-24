import { NextFunction, Request, Response } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import type { UserRecord, UserRole } from '../db';
import { emailOf, phoneOf } from '../engines/logins';

export interface AuthClaims {
  id: string;
  role: UserRole;
  email: string;
  retailerId?: string;
  manufacturerId?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthClaims;
    }
  }
}

let warnedMissingSecret = false;

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (secret) return secret;

  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be configured in production');
  }
  if (!warnedMissingSecret) {
    warnedMissingSecret = true;
    console.warn('[auth] JWT_SECRET not set; using the development secret');
  }
  return 'dev_only_channelpro_jwt_fallback_not_for_prod';
}

export function signAuthToken(user: UserRecord): string {
  const payload: AuthClaims = {
    id: user.id,
    role: user.role,
    email: user.email,
    ...(user.retailerId ? { retailerId: user.retailerId } : {}),
    ...(user.manufacturerId ? { manufacturerId: user.manufacturerId } : {}),
  };

  return jwt.sign(payload, getJwtSecret(), {
    subject: user.id,
    expiresIn: '24h',
  });
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret()) as jwt.JwtPayload & AuthClaims & { ws?: number };
    // Workspace (subscriber) tokens are only valid on /api/ws routes.
    if (decoded.ws) {
      return res.status(401).json({ error: 'Invalid or expired authentication token' });
    }
    req.user = {
      id: decoded.id || (typeof decoded.sub === 'string' ? decoded.sub : ''),
      role: decoded.role,
      email: decoded.email,
      retailerId: decoded.retailerId,
      manufacturerId: decoded.manufacturerId,
    };
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Forbidden: role '${req.user.role}' cannot perform this action`,
      });
    }
    return next();
  };
}

export const loginRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.LOGIN_RATE_LIMIT_MAX || 30),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts, please try again shortly.' },
});

/** Guessing a PIN or a password. Only wrong tries count, and only against the login being guessed. */
export const guessLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.WRONG_TRIES_MAX || 10),
  skipSuccessfulRequests: true,
  standardHeaders: false,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const { email, code, phone } = (req.body || {}) as Record<string, unknown>;
    // A PIN is short, so it is protected from everywhere together. A password would let strangers lock its owner out.
    return code ? `pin ${String(code).toUpperCase()} ${phoneOf(phone)}` : `mail ${emailOf(email)} ${ipKeyGenerator(req.ip || '')}`;
  },
  message: { error: 'Too many wrong tries. Please wait 15 minutes and try again.' },
});

/** Each data question costs an LLM call and a DB query: cap them per signed-in account. */
export const askDataRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.ASK_DATA_RATE_LIMIT_MAX || 15),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.wsAccount?.id || 'anonymous',
  validate: { keyGeneratorIpFallback: false },
  message: { error: 'Too many data questions, please wait a minute.' },
});

export const clientErrorLimiter = rateLimit({ windowMs: 60 * 1000, max: 10, standardHeaders: false, legacyHeaders: false });
