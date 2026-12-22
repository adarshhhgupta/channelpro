import { Request, Response } from 'express';
import type { Account } from '../engines/workspace.engine';
import { callMl, UpstreamStatus } from '../lib/mlService';
import { routeQuestion } from '../ml/router';
import { handleRouteError } from '../repositories/errors';
import { activeWsStore } from '../repositories/workspace.store';
import { answerDirectly } from '../services/smart.service';
import { signWsToken } from '../services/workspace.service';
import { textSqlConfigured } from '../textsql/runner';
import { runDataQuestion } from './textsql.controller';

const MAX_QUESTION_LENGTH = 1000;
type Reply = { status: number; body: Record<string, unknown> };

function readQuestion(req: Request): string | Reply {
  const acc = req.wsAccount as Account;
  if (acc.role !== 'owner') return { status: 403, body: { error: 'The assistant is available to workspace owners' } };
  const q = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  if (!q) return { status: 400, body: { error: 'Please type a question' } };
  if (q.length > MAX_QUESTION_LENGTH) return { status: 400, body: { error: `Question is too long (max ${MAX_QUESTION_LENGTH} characters)` } };
  return q;
}

/**
 * Forwards the question to ml_service together with a 2-minute token for THIS account. The
 * assistant presents that token to our own /mcp endpoint, which re-verifies it and derives the
 * tenant from the account - the model never supplies a tenant, and the long-lived session token
 * never leaves the backend.
 */
async function assistantReply(acc: Account, question: string): Promise<Reply> {
  try {
    const upstream = await callMl('/assistant/ask', { question, role: 'owner', mcp_token: signWsToken(acc, '2m') });
    if (!upstream.ok) return { status: 502, body: { error: 'The assistant service returned an error' } };
    return { status: 200, body: (await upstream.json()) as Record<string, unknown> };
  } catch (err) {
    if (err instanceof UpstreamStatus) return { status: 502, body: { error: 'The assistant service returned an error' } };
    return { status: 503, body: { error: 'The assistant service is unreachable right now' } };
  }
}

/** POST /api/ws/assistant/ask (behind requireWorkspace, owner only). */
export const askAssistant = async (req: Request, res: Response) => {
  const q = readQuestion(req);
  const r = typeof q === 'string' ? await assistantReply(req.wsAccount as Account, q) : q;
  return res.status(r.status).json(r.body);
};

/**
 * POST /api/ws/ask: one box for every question. The router sends it to the cheapest thing that can
 * answer it well: live data (free, instant), text-to-SQL, or the language-model assistant.
 */
export const ask = async (req: Request, res: Response) => {
  const q = readQuestion(req);
  if (typeof q !== 'string') return res.status(q.status).json(q.body);
  const acc = req.wsAccount as Account;
  try {
    const { route, confidence } = routeQuestion(q);
    if (route !== 'data' && route !== 'policy' && confidence >= 0.6) {
      return res.json({ via: 'live', topic: route, confidence, ...(await answerDirectly(route, await activeWsStore.load(acc.tenantId), new Date().toISOString())) });
    }
    if (route === 'data' && confidence >= 0.5 && textSqlConfigured()) {
      const r = await runDataQuestion(acc, q.slice(0, 500));
      if (r.status === 200) {
        const rows = r.body.rows as Record<string, unknown>[];
        const columns = r.body.columns as string[];
        return res.json({ via: 'sql', topic: 'data', confidence, answer: rows.length ? `Found ${rows.length} result${rows.length > 1 ? 's' : ''}.` : 'Nothing matched that question.', columns, rows: rows.map((x) => columns.map((c) => (x[c] === null || x[c] === undefined ? '-' : String(x[c])))), sql: r.body.sql });
      }
    }
    const r = await assistantReply(acc, q);
    if (r.status === 200) return res.json({ via: 'assistant', topic: route, confidence, answer: String(r.body.answer || ''), citations: r.body.citations || [] });
    return res.status(503).json({ error: 'The AI assistant is not available right now. You can still ask about low stock, dues, staff or what to reorder.' });
  } catch (err) {
    return handleRouteError(res, err);
  }
};
