import { Request, Response } from 'express';
import type { Account } from '../engines/workspace.engine';
import { SCHEMA_DOC } from '../textsql/schema';
import { runTenantQuery, textSqlConfigured } from '../textsql/runner';
import { SqlRejected, validateSelectOnly } from '../textsql/validator';

const MAX_QUESTION_LENGTH = 500;

async function generateSql(question: string): Promise<string> {
  const base = (process.env.ML_SERVICE_URL || 'http://localhost:8000').replace(/\/+$/, '');
  const res = await fetch(`${base}/text_to_sql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, schema: SCHEMA_DOC }),
    signal: AbortSignal.timeout(45_000),
  });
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

  let sql: string;
  try {
    sql = await generateSql(question);
  } catch {
    return res.status(503).json({ error: 'The query assistant is unavailable right now' });
  }

  let safeSql: string;
  try {
    safeSql = validateSelectOnly(sql);
  } catch (err) {
    console.warn(`[text-to-sql] rejected generated SQL for tenant ${acc.tenantId}: ${err instanceof SqlRejected ? err.message : 'invalid'}`);
    return res.status(422).json({ error: 'That question produced a query the safety checks rejected. Try rephrasing it.', sql });
  }

  try {
    const result = await runTenantQuery(acc.tenantId, safeSql);
    return res.json({ question, sql: safeSql, ...result, rowCount: result.rows.length });
  } catch {
    // Database error text can name internals; keep it server-side.
    console.warn(`[text-to-sql] query failed for tenant ${acc.tenantId}`);
    return res.status(400).json({ error: 'The generated query could not be run. Try rephrasing the question.', sql: safeSql });
  }
};
