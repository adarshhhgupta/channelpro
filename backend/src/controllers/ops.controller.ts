import { timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import type { Account } from '../engines/workspace.engine';
import { connect, credsFor, disconnect, handleInbound, handleRazorpayEvent, listIntegrations, parseForWorkspace, payInvoice } from '../integrations/service';
import { inboundMessages } from '../integrations/whatsapp';
import { captureError } from '../lib/monitoring';
import { logger } from '../lib/logger';
import { sha256, validHmac } from '../lib/secretbox';
import { AuditEntry, firstBroken } from '../ops/audit';
import type { Provider } from '../ops/ops.store';
import { ForbiddenError, handleRouteError, NotFoundError, ValidationError } from '../repositories/errors';
import { loadWorkspace, opsFor } from '../repositories/workspace.store';

/** Runs a handler and turns whatever it throws into the right HTTP answer. */
export const route = (h: (req: Request, acc: Account) => Promise<unknown>) => async (req: Request, res: Response) => {
  try {
    return res.json(await h(req, req.wsAccount as Account));
  } catch (err) {
    return handleRouteError(res, err);
  }
};
export const ownerRoute = (h: (req: Request, acc: Account) => Promise<unknown>) =>
  route(async (req, acc) => {
    if (acc.role !== 'owner') throw new ForbiddenError('Only the owner can see this');
    return h(req, acc);
  });

const provider = (req: Request): Provider => {
  const p = req.params.provider;
  if (p !== 'razorpay' && p !== 'whatsapp') throw new NotFoundError('Unknown service');
  return p;
};

export const getIntegrations = ownerRoute((_req, acc) => listIntegrations(acc));
export const putIntegration = ownerRoute((req, acc) => connect(acc, provider(req), req.body || {}));
export const deleteIntegration = ownerRoute((req, acc) => disconnect(acc, provider(req)));
export const createPaymentLink = route((req, acc) => payInvoice(acc, req.body?.invoiceId));

export const parseMessage = ownerRoute(async (req, acc) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text) throw new ValidationError('Paste the message first');
  const { items, unclear } = parseForWorkspace(await loadWorkspace(acc.tenantId), text);
  return { items, unclear };
});

/* ---- Audit trail ---- */

export const getAudit = ownerRoute(async (req, acc) => {
  const before = Number(req.query.before) || undefined;
  return { entries: await opsFor(acc.tenantId).listAudit(acc.tenantId, { before, limit: 50 }) };
});

export const verifyAudit = ownerRoute(async (_req, acc) => {
  // Walks the chain in pages, carrying the last hash across so page boundaries are checked too.
  let checked = 0;
  let after = 0;
  let last: AuditEntry | null = null;
  for (;;) {
    const page: AuditEntry[] = await opsFor(acc.tenantId).listAudit(acc.tenantId, { after, limit: 500, ascending: true });
    if (!page.length) return { ok: true, checked };
    const broken: number | null = firstBroken(page, last);
    if (broken !== null) return { ok: false, checked, brokenAt: broken };
    checked += page.length;
    last = page[page.length - 1];
    after = last.seq;
  }
});
/* ---- Webhooks: public endpoints, trusted only because of their signature ---- */

export async function razorpayWebhook(req: Request, res: Response) {
  const tenantId = req.params.tenantId;
  const c = await credsFor(tenantId, 'razorpay');
  if (!c || !req.rawBody || !validHmac(req.rawBody, c.webhookSecret, req.get('x-razorpay-signature'))) return res.status(401).json({ error: 'Invalid signature' });
  try {
    await handleRazorpayEvent(tenantId, (req.get('x-razorpay-event-id') || sha256(req.rawBody.toString('utf8'))).slice(0, 160), req.body);
    return res.json({ ok: true });
  } catch (err) {
    // A 5xx makes Razorpay send it again later, which is what we want.
    captureError(err, 'razorpay-webhook', { tenantId });
    return res.status(500).json({ error: 'Could not process, please resend' });
  }
}

export async function whatsappVerify(req: Request, res: Response) {
  const c = await credsFor(req.params.tenantId, 'whatsapp');
  const given = Buffer.from(String(req.query['hub.verify_token'] || ''));
  const want = Buffer.from(c?.verifyToken || '');
  if (!c || given.length !== want.length || !timingSafeEqual(given, want)) return res.sendStatus(403);
  return res.type('text/plain').send(String(req.query['hub.challenge'] || '').slice(0, 200));
}

export async function whatsappWebhook(req: Request, res: Response) {
  const tenantId = req.params.tenantId;
  const c = await credsFor(tenantId, 'whatsapp');
  if (!c || !req.rawBody || !validHmac(req.rawBody, c.appSecret, req.get('x-hub-signature-256')?.replace(/^sha256=/, ''))) return res.status(401).json({ error: 'Invalid signature' });
  try {
    for (const m of inboundMessages(req.body, c.phoneNumberId)) await handleInbound(tenantId, m);
    return res.json({ ok: true });
  } catch (err) {
    captureError(err, 'whatsapp-webhook', { tenantId });
    return res.status(500).json({ error: 'Could not process, please resend' });
  }
}

/** Errors seen in people's browsers, so problems on their side reach us too. */
export function clientError(req: Request, res: Response) {
  const cut = (v: unknown, n: number) => String(v ?? '').slice(0, n);
  logger.error({ where: 'browser', message: cut(req.body?.message, 300), stack: cut(req.body?.stack, 2000), page: cut(req.body?.page, 200) }, 'browser error');
  return res.status(204).end();
}
