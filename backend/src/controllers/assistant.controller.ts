import { Request, Response } from 'express';
import type { Account } from '../engines/workspace.engine';
import { isVisit } from '../engines/workspace.sample';
import { callMl, llmEnabled } from '../lib/mlService';
import { routeQuestion } from '../ml/router';
import { handleRouteError } from '../repositories/errors';
import { loadWorkspace } from '../repositories/workspace.store';
import { answerFromPolicy, smallTalk } from '../services/policy';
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
  if (llmEnabled()) {
    try {
      const upstream = await callMl(acc.tenantId, '/assistant/ask', { question, role: 'owner', mcp_token: signWsToken(acc, '2m') });
      const body = upstream.ok ? ((await upstream.json()) as Record<string, unknown>) : null;
      if (body && !body.error && body.answer) return { status: 200, body: { ...body, via: 'assistant' } };
    } catch {
      /* off, over its limit or down: the documents can still answer */
    }
  }
  return { status: 200, body: { question, ...answerFromPolicy(question), via: 'policy' } };
}

/** POST /api/assistant/ask: answers from the policies. Open to everybody, so it never uses paid AI. */
export const askPolicy = (req: Request, res: Response) => {
  const q = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  if (!q) return res.status(400).json({ error: 'Please type a question' });
  if (q.length > MAX_QUESTION_LENGTH) return res.status(400).json({ error: 'That question is too long' });
  return res.json({ question: q, ...(smallTalk(q) || answerFromPolicy(q)), via: 'policy' });
};

/** POST /api/ws/assistant/ask (behind requireWorkspace, owner only). */
export const askAssistant = async (req: Request, res: Response) => {
  const q = readQuestion(req);
  const chat = typeof q === 'string' ? smallTalk(q) : null;
  const r = chat ? { status: 200, body: { via: 'policy', ...chat } } : typeof q === 'string' ? await assistantReply(req.wsAccount as Account, q) : q;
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
  const chat = smallTalk(q);
  if (chat) return res.json({ via: 'policy', ...chat });
  try {
    const { route, confidence } = routeQuestion(q);
    if (route !== 'data' && route !== 'policy' && confidence >= 0.6) {
      return res.json({ via: 'live', topic: route, confidence, ...(await answerDirectly(route, await loadWorkspace(acc.tenantId), new Date().toISOString())) });
    }
    // A visitor's sample company is not in the database, so there is nothing to query for it.
    if (route === 'data' && confidence >= 0.5 && textSqlConfigured() && llmEnabled() && !isVisit(acc.tenantId)) {
      const r = await runDataQuestion(acc, q.slice(0, 500));
      if (r.status === 200) {
        const rows = r.body.rows as Record<string, unknown>[];
        const columns = r.body.columns as string[];
        return res.json({ via: 'sql', topic: 'data', confidence, answer: rows.length ? `Found ${rows.length} result${rows.length > 1 ? 's' : ''}.` : 'Nothing matched that question.', columns, rows: rows.map((x) => columns.map((c) => (x[c] === null || x[c] === undefined ? '-' : String(x[c])))), sql: r.body.sql });
      }
    }
    const r = await assistantReply(acc, q);
    return res.json({ topic: route, confidence, via: r.body.via, answer: String(r.body.answer || ''), citations: r.body.citations || [] });
  } catch (err) {
    return handleRouteError(res, err);
  }
};
