import { Request, Response } from 'express';
import type { Account } from '../engines/workspace.engine';
import { signWsToken } from '../services/workspace.service';

const MAX_QUESTION_LENGTH = 1000;

/**
 * POST /api/ws/assistant/ask (behind requireWorkspace, owner only).
 * Forwards the question to ml_service together with a 2-minute token for THIS account. The
 * assistant presents that token to our own /mcp endpoint, which re-verifies it and derives the
 * tenant from the account - the model never supplies a tenant, and the long-lived session token
 * never leaves the backend.
 */
export const askAssistant = async (req: Request, res: Response) => {
  const acc = req.wsAccount as Account;
  if (acc.role !== 'owner') return res.status(403).json({ error: 'The assistant is available to workspace owners' });

  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  if (!question) return res.status(400).json({ error: 'Please type a question' });
  if (question.length > MAX_QUESTION_LENGTH) return res.status(400).json({ error: `Question is too long (max ${MAX_QUESTION_LENGTH} characters)` });

  const base = (process.env.ML_SERVICE_URL || 'http://localhost:8000').replace(/\/+$/, '');
  try {
    const upstream = await fetch(`${base}/assistant/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, role: 'owner', mcp_token: signWsToken(acc, '2m') }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!upstream.ok) return res.status(502).json({ error: 'The assistant service returned an error' });
    return res.json(await upstream.json());
  } catch {
    return res.status(503).json({ error: 'The assistant service is unreachable right now' });
  }
};
