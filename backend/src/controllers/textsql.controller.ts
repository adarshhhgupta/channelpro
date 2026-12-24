import { Request, Response } from 'express';
import type { Account } from '../engines/workspace.engine';
import { logger } from '../lib/logger';
import { callMl } from '../lib/mlService';
import { SCHEMA_DOC } from '../textsql/schema';
import { runTenantQuery, textSqlConfigured } from '../textsql/runner';

const MAX_QUESTION_LENGTH = 500;

async function generateSql(tenantId: string, question: string): Promise<string> {
  const res = await callMl(tenantId, '/text_to_sql', { question, schema: SCHEMA_DOC });
  if (!res.ok) throw new Error(`generator ${res.status}`);
  const body = (await res.json()) as { sql?: unknown };
  if (typeof body.sql !== 'string') throw new Error('generator returned no SQL');
  return body.sql;
}

/**
 * POST /api/ws/ask-data (requireWorkspace + owner only + rate limited).
 * question -> LLM-written SQL -> validated as one SELECT over allow-listed views -> run as the
 * restricted role with the tenant set by the server. The LLM output is never trusted: the tenant
 * comes from `req.wsAccount`, never from the question, the SQL or any request field.
 */
export const askData = async (req: Request, res: Response) => {
  const acc = req.wsAccount as Account;
  if (acc.role !== 'owner') return res.status(403).json({ error: 'Data questions are available to workspace owners' });
  if (!textSqlConfigured()) return res.status(503).json({ error: 'Data questions are not enabled on this server' });

  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  if (!question) return res.status(400).json({ error: 'Please type a question' });
  if (question.length > MAX_QUESTION_LENGTH) return res.status(400).json({ error: `Question is too long (max ${MAX_QUESTION_LENGTH} characters)` });

  const r = await runDataQuestion(acc, question);
  return res.status(r.status).json(r.body);
};

export async function runDataQuestion(acc: Account, question: string): Promise<{ status: number; body: Record<string, unknown> }> {
  let sql: string;
  try {
    sql = await generateSql(acc.tenantId, question);
  } catch {
    return { status: 503, body: { error: 'The query assistant is unavailable right now' } };
  }

  const { SqlRejected, validateSelectOnly } = await import('../textsql/validator'); // a large parser, loaded on first use
  let safeSql: string;
  try {
    safeSql = validateSelectOnly(sql);
  } catch (err) {
    logger.warn(`[text-to-sql] rejected generated SQL for tenant ${acc.tenantId}: ${err instanceof SqlRejected ? err.message : 'invalid'}`);
    return { status: 422, body: { error: 'That question produced a query the safety checks rejected. Try rephrasing it.', sql } };
  }

  try {
    const result = await runTenantQuery(acc.tenantId, safeSql);
    return { status: 200, body: { question, sql: safeSql, ...result, rowCount: result.rows.length } };
  } catch {
    // Database error text can name internals; keep it server-side.
    logger.warn(`[text-to-sql] query failed for tenant ${acc.tenantId}`);
    return { status: 400, body: { error: 'The generated query could not be run. Try rephrasing the question.', sql: safeSql } };
  }
}
