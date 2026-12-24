import { NextFunction, Request, Response } from 'express';
import { Account, isWsCommand, PLANS, STAFF_CATEGORIES } from '../engines/workspace.engine';
import { handleRouteError, NotFoundError } from '../repositories/errors';
import { activeWsStore } from '../repositories/workspace.store';
import { openVisit } from '../services/demo.service';
import { changeLogin, currentAccount, ownerLogin, pinLogin, renewed, resetPassword, runAction, signup, stateFor, verifyWsToken, WsClaims } from '../services/workspace.service';

declare global {
  namespace Express {
    interface Request {
      wsAccount?: Account;
      wsClaims?: WsClaims;
    }
  }
}

/**
 * Accepts only workspace tokens. On its own this is only for handlers that then check the account in
 * the workspace they load (stateFor, runAction); every other route uses requireWorkspace.
 */
export function requireToken(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return res.status(401).json({ error: 'Please log in' });
  try {
    req.wsClaims = verifyWsToken(token);
  } catch {
    return res.status(401).json({ error: 'Your session has expired. Please log in again.' });
  }
  return next();
}

/** Also re-reads the account, so switched-off logins stop at once. */
export function requireWorkspace(req: Request, res: Response, next: NextFunction) {
  return requireToken(req, res, async () => {
    try {
      req.wsAccount = await currentAccount(req.wsClaims as WsClaims);
    } catch (err) {
      // A database problem is not a bad login: answering 401 here would sign everybody out.
      return handleRouteError(res, err);
    }
    return next();
  });
}

/** Sends a view with its tag, which the app returns when it asks again. */
const reply = (res: Response, { tag, ...body }: { tag: string } & Record<string, unknown>) => res.set({ ETag: tag, 'Cache-Control': 'no-store' }).json(body);

/** Where accounts made on this server are kept. The login pages say so when that is only this computer. */
const KEPT_IN = { postgres: 'cloud', file: 'this computer', memory: 'nowhere' };
export const wsPublicInfo = (_req: Request, res: Response) => res.json({ plans: PLANS, staffCategories: STAFF_CATEGORIES, keptIn: KEPT_IN[activeWsStore.mode] });

/** Brings the server up to date with what a visitor did in the live demo. */
export const wsDemo = async (req: Request, res: Response) => {
  try {
    return res.json(await openVisit(req.body));
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const wsSignup = async (req: Request, res: Response) => {
  try {
    return reply(res.status(201), { ...(await signup(req.body)) });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const wsLogin = async (req: Request, res: Response) => {
  try {
    return reply(res, { ...(await ownerLogin(req.body?.email, req.body?.password, req.body?.remember)) });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const wsReset = async (req: Request, res: Response) => {
  try {
    return reply(res, { ...(await resetPassword(req.body)) });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const wsChangeLogin = async (req: Request, res: Response) => {
  try {
    return reply(res, { ...(await changeLogin(req.wsClaims as WsClaims, req.body)) });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const wsPinLogin = async (req: Request, res: Response) => {
  try {
    return reply(res, { ...(await pinLogin(req.body?.code, req.body?.phone, req.body?.pin, req.body?.remember)) });
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const wsState = async (req: Request, res: Response) => {
  try {
    // Open tabs ask every 25 seconds, and nearly always nothing has changed.
    const claims = req.wsClaims as WsClaims;
    const now = await stateFor(claims, req.get('if-none-match'));
    const token = await renewed(claims);
    if (token) res.set('X-Session', token);
    return now ? reply(res, { tag: now.tag, ...now.view }) : res.status(304).end();
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const wsAction = async (req: Request, res: Response) => {
  try {
    const name = req.params.name;
    if (!isWsCommand(name)) throw new NotFoundError(`Unknown action ${name}`);
    // The fresh view goes back with the result, so the app updates in one round trip.
    return reply(res, { ...(await runAction(req.wsClaims as WsClaims, name, req.body, undefined, req.get('idempotency-key'))) });
  } catch (err) {
    return handleRouteError(res, err);
  }
};
