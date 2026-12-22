import { NextFunction, Request, Response } from 'express';
import { Account, isWsCommand, PLANS, STAFF_CATEGORIES } from '../engines/workspace.engine';
import { handleRouteError, NotFoundError } from '../repositories/errors';
import { DEMO } from '../services/workspace.demo';
import { currentAccount, ownerLogin, pinLogin, runAction, signup, stateFor, verifyWsToken, WsClaims } from '../services/workspace.service';

declare global {
  namespace Express {
    interface Request {
      wsAccount?: Account;
    }
  }
}

/** Accepts only workspace tokens, and re-reads the account so switched-off logins stop at once. */
export async function requireWorkspace(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return res.status(401).json({ error: 'Please log in' });
  let claims: WsClaims;
  try {
    claims = verifyWsToken(token);
  } catch {
    return res.status(401).json({ error: 'Your session has expired. Please log in again.' });
  }
  try {
    req.wsAccount = await currentAccount(claims);
  } catch (err) {
    // A database problem is not a bad login: answering 401 here would sign everybody out.
    return handleRouteError(res, err);
  }
  return next();
}

export const wsPublicInfo = (_req: Request, res: Response) =>
  res.json({
    plans: PLANS,
    staffCategories: STAFF_CATEGORIES,
    demo: process.env.WS_DEMO === 'false' ? null : { code: DEMO.code, ownerEmail: DEMO.ownerEmail, ownerPassword: DEMO.ownerPassword, pin: DEMO.pin, logins: DEMO.logins },
  });

export const wsSignup = async (req: Request, res: Response) => {
  try {
    return res.status(201).json(await signup(req.body));
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const wsLogin = async (req: Request, res: Response) => {
  try {
    return res.json(await ownerLogin(req.body?.email, req.body?.password));
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const wsPinLogin = async (req: Request, res: Response) => {
  try {
    return res.json(await pinLogin(req.body?.code, req.body?.phone, req.body?.pin));
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const wsState = async (req: Request, res: Response) => {
  try {
    return res.json(await stateFor(req.wsAccount as Account));
  } catch (err) {
    return handleRouteError(res, err);
  }
};

export const wsAction = async (req: Request, res: Response) => {
  try {
    const name = req.params.name;
    if (!isWsCommand(name)) throw new NotFoundError(`Unknown action ${name}`);
    const acc = req.wsAccount as Account;
    const result = await runAction(acc, name, req.body, undefined, req.get('idempotency-key'));
    // Send the fresh view back so the app updates in one round trip.
    return res.json({ result, view: await stateFor(acc) });
  } catch (err) {
    return handleRouteError(res, err);
  }
};
