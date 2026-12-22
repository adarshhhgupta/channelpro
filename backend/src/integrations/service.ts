import { randomBytes } from 'node:crypto';
import { Account, formatInr, InboundMessage, invoicePaid, normalizePhone, Order, PaymentLink, WsData } from '../engines/workspace.engine';
import { parseOrderMessage, ParsedOrderMessage } from '../engines/insights.engine';
import { logger } from '../lib/logger';
import { captureError } from '../lib/monitoring';
import { CircuitOpenError } from '../lib/resilience';
import { open, seal, sha256 } from '../lib/secretbox';
import { activeOps, Provider } from '../ops/ops.store';
import { kickOutbox, onTopic, PermanentError } from '../ops/outbox';
import { AppError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../repositories/errors';
import { activeWsStore } from '../repositories/workspace.store';
import { newId, runSystem } from '../services/workspace.service';
import { UpstreamError } from './http';
import { razorpay, RazorpayCreds, RzpLink, RzpPayment } from './razorpay';
import { InboundText, whatsapp, WhatsAppCreds } from './whatsapp';

type CredsOf = { razorpay: RazorpayCreds; whatsapp: WhatsAppCreds };
const aad = (tenantId: string, p: Provider) => `${tenantId}:${p}`;

export async function credsFor<P extends Provider>(tenantId: string, provider: P): Promise<CredsOf[P] | null> {
  const row = await activeOps.getIntegration(tenantId, provider);
  if (!row) return null;
  try {
    return open<CredsOf[P]>(row.sealed, aad(tenantId, provider));
  } catch (err) {
    // Happens if CREDENTIALS_KEY changed. The owner has to connect again.
    captureError(err, 'integration-credentials', { tenantId, provider });
    return null;
  }
}

function friendly(err: unknown, name: string): unknown {
  if (err instanceof UpstreamError) return err.retryable ? new AppError(503, `${name} is not responding right now. Please try again in a minute.`) : new ValidationError(`${name} said: ${err.message}`);
  if (err instanceof CircuitOpenError) return new AppError(503, `${name} is not responding right now. Please try again in a minute.`);
  return err;
}

const publicBase = () => (process.env.PUBLIC_API_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5000').replace(/\/+$/, '');
const appUrl = () => (process.env.PUBLIC_APP_URL || 'https://channelpro-frontend.onrender.com').replace(/\/+$/, '');
export const webhookUrl = (tenantId: string, p: Provider) => `${publicBase()}/api/webhooks/${p}/${tenantId}`;

/* ------------------------------ Connecting ------------------------------ */

export async function listIntegrations(acc: Account) {
  const out = [];
  for (const provider of ['razorpay', 'whatsapp'] as Provider[]) {
    const row = await activeOps.getIntegration(acc.tenantId, provider);
    out.push({ provider, connected: Boolean(row), info: row?.public || {}, webhookUrl: webhookUrl(acc.tenantId, provider), updatedAt: row?.updatedAt || null });
  }
  return out;
}

const field = (v: unknown, name: string, re: RegExp): string => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!re.test(s)) throw new ValidationError(`Check the ${name}`);
  return s;
};

export async function connect(acc: Account, provider: Provider, input: Record<string, unknown>) {
  const { tenant } = await activeWsStore.load(acc.tenantId);
  if (tenant.isDemo) throw new ForbiddenError('Connecting accounts is turned off in the shared demo. Start a free trial to try it.');
  let creds: RazorpayCreds | WhatsAppCreds;
  let info: Record<string, unknown>;
  let once: Record<string, string>;
  try {
    if (provider === 'razorpay') {
      const c: RazorpayCreds = { keyId: field(input.keyId, 'Key ID (it starts with rzp_)', /^rzp_(test|live)_\w{6,40}$/), keySecret: field(input.keySecret, 'Key Secret', /^\S{8,100}$/), webhookSecret: randomBytes(24).toString('hex') };
      await razorpay.verify(c);
      creds = c;
      info = { keyId: c.keyId, mode: c.keyId.startsWith('rzp_live') ? 'live' : 'test' };
      once = { webhookSecret: c.webhookSecret };
    } else {
      const c: WhatsAppCreds = { phoneNumberId: field(input.phoneNumberId, 'Phone number ID', /^\d{6,24}$/), accessToken: field(input.accessToken, 'Access token', /^\S{20,600}$/), appSecret: field(input.appSecret, 'App secret', /^[0-9a-fA-F]{32}$/), verifyToken: randomBytes(16).toString('hex') };
      const v = await whatsapp.verify(c);
      creds = c;
      info = { phone: v.display_phone_number || '', name: v.verified_name || '' };
      once = { verifyToken: c.verifyToken };
    }
  } catch (err) {
    throw friendly(err, provider === 'razorpay' ? 'Razorpay' : 'WhatsApp');
  }
  await activeOps.saveIntegration({ tenantId: acc.tenantId, provider, public: info, sealed: seal(creds, aad(acc.tenantId, provider)) });
  await runSystem(acc.tenantId, acc.name, () => ({ command: 'saveSetting', input: { id: provider === 'razorpay' ? 'online_pay' : 'whatsapp', enabled: true } }));
  return { provider, connected: true, info, webhookUrl: webhookUrl(acc.tenantId, provider), showOnce: once };
}

export async function disconnect(acc: Account, provider: Provider) {
  await activeOps.deleteIntegration(acc.tenantId, provider);
  await runSystem(acc.tenantId, acc.name, () => ({ command: 'saveSetting', input: { id: provider === 'razorpay' ? 'online_pay' : 'whatsapp', enabled: false } }));
  return { provider, connected: false };
}

/* ------------------------------- Payments ------------------------------- */

const LINK_REUSE_MS = 5 * 86_400_000;

export async function payInvoice(acc: Account, invoiceId: unknown): Promise<{ url: string; amount: number }> {
  if (acc.role !== 'owner' && acc.role !== 'retailer') throw new ForbiddenError('You do not have access to this action');
  const data = await activeWsStore.load(acc.tenantId);
  const inv = data.invoices.find((i) => i.id === invoiceId);
  if (!inv || (acc.role === 'retailer' && inv.retailerId !== acc.refId)) throw new NotFoundError('Bill not found');
  const amount = inv.amount - invoicePaid(data, inv.id);
  if (amount < 100) throw new ConflictError('This bill is already paid');
  const existing = data.paymentLinks.find((l) => l.invoiceId === inv.id && l.status === 'open' && l.amount === amount && Date.now() - Date.parse(l.createdAt) < LINK_REUSE_MS);
  if (existing) return { url: existing.url, amount };
  const creds = await credsFor(acc.tenantId, 'razorpay');
  if (!creds) throw new ConflictError('Online payment is not switched on by the distributor yet');
  const shop = data.retailers.find((r) => r.id === inv.retailerId);
  let link: RzpLink;
  try {
    link = await razorpay.createLink(creds, { amount, reference: newId('cp').slice(0, 40), description: `Bill ${inv.number} - ${data.tenant.companyName}`.slice(0, 200), name: shop?.shopName || 'Shop', phone: shop?.phone || '', callbackUrl: `${appUrl()}/?paid=${encodeURIComponent(inv.number)}` });
  } catch (err) {
    throw friendly(err, 'Razorpay');
  }
  const rec: PaymentLink = { id: link.id, invoiceId: inv.id, retailerId: inv.retailerId, amount, url: link.short_url, status: 'open', paymentId: null, createdAt: new Date().toISOString() };
  await runSystem(acc.tenantId, 'Razorpay', (d) => ({
    command: 'openPaymentLink',
    input: { link: rec },
    // The page being replaced would still take money for an old amount, so close it at Razorpay too.
    outbox: () => d.paymentLinks.filter((l) => l.invoiceId === inv.id && l.status === 'open' && l.id !== rec.id).map((l) => ({ id: `cancel_${l.id}`, topic: 'razorpay.cancel', payload: { linkId: l.id } })),
  }));
  kickOutbox();
  return { url: rec.url, amount };
}

/** Books a captured gateway payment. Safe to call any number of times for the same payment. */
export async function settle(tenantId: string, linkId: string, p: RzpPayment): Promise<{ duplicate: boolean } | null> {
  const gatewayPaymentId = p.payment_id || p.id;
  const amount = Number(p.amount);
  if (!gatewayPaymentId || p.status !== 'captured' || (p.currency && p.currency !== 'INR') || !Number.isInteger(amount) || amount <= 0) return null;
  return runSystem(tenantId, 'Razorpay', () => ({ command: 'settlePaymentLink', input: { id: linkId, gatewayPaymentId, amount } }));
}

export async function handleRazorpayEvent(tenantId: string, eventId: string, body: any): Promise<void> {
  if (!(await activeOps.receive('razorpay', tenantId, eventId))) return;
  const linkId = body?.payload?.payment_link?.entity?.id;
  if (body?.event === 'payment_link.paid' && typeof linkId === 'string') {
    try {
      await settle(tenantId, linkId, body.payload.payment?.entity ?? {});
    } catch (err) {
      // A link made outside ChannelPro on the same Razorpay account: not ours to book.
      if (!(err instanceof NotFoundError)) throw err;
      logger.info({ tenantId, linkId }, 'payment link not made by ChannelPro, ignored');
    }
  } else if ((body?.event === 'payment_link.expired' || body?.event === 'payment_link.cancelled') && typeof linkId === 'string') {
    await runSystem(tenantId, 'Razorpay', () => ({ command: 'closePaymentLink', input: { id: linkId } }));
  }
  // Marked only after the work committed: if we crash before this, the retry runs again and is harmless.
  await activeOps.processed('razorpay', tenantId, eventId);
}

/** Catches payments whose webhook never reached us, by asking Razorpay about links still open here. */
export async function reconcilePayments(tenantId: string): Promise<number> {
  const creds = await credsFor(tenantId, 'razorpay');
  if (!creds) return 0;
  const data = await activeWsStore.load(tenantId);
  const now = Date.now();
  const age = (l: PaymentLink) => now - Date.parse(l.createdAt);
  const check = data.paymentLinks
    .filter((l) => (l.status === 'open' && age(l) > 120_000 && age(l) < 60 * 86_400_000) || (l.status === 'closed' && age(l) < 3 * 86_400_000))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 40);
  let booked = 0;
  for (const l of check) {
    const remote = await razorpay.getLink(creds, l.id);
    for (const p of remote.payments || []) {
      const r = await settle(tenantId, l.id, p);
      if (r && !r.duplicate) booked += 1;
    }
    if (l.status === 'open' && (remote.status === 'expired' || remote.status === 'cancelled')) {
      await runSystem(tenantId, 'Razorpay', () => ({ command: 'closePaymentLink', input: { id: l.id } }));
    }
  }
  if (booked) logger.warn({ tenantId, booked }, 'reconciler booked payments whose webhook was missed');
  return booked;
}

export async function reconcileAll(): Promise<void> {
  for (const tenantId of await activeOps.tenantsWith('razorpay')) {
    try {
      await reconcilePayments(tenantId);
    } catch (err) {
      logger.warn({ err, tenantId }, 'reconciliation failed, will retry on the next run');
    }
  }
}

/* ------------------------------- WhatsApp ------------------------------- */

export function parseForWorkspace(data: WsData, text: string): { parsed: ParsedOrderMessage; items: { productId: string; qty: number }[]; unclear: string[] } {
  const active = data.products.filter((p) => p.active);
  const bySku = new Map(active.map((p) => [p.sku, p]));
  const parsed = parseOrderMessage(text.slice(0, 1500), active.map((p) => ({ sku: p.sku, name: p.name })));
  const items: { productId: string; qty: number }[] = [];
  const unclear: string[] = [];
  for (const l of parsed.lines) {
    const p = l.sku ? bySku.get(l.sku) : undefined;
    // Two products matching equally well is a guess, and a guess must not become an order.
    const tie = l.alternatives[0] && l.alternatives[0].confidence >= l.confidence;
    if (p && l.quantity && l.quantity > 0 && l.quantity <= 100_000 && l.confidence >= 0.6 && !tie) items.push({ productId: p.id, qty: l.quantity });
    else unclear.push(l.raw);
  }
  return { parsed, items, unclear };
}

export async function handleInbound(tenantId: string, m: InboundText): Promise<void> {
  if (!(await activeOps.receive('whatsapp', tenantId, m.id))) return;
  await runSystem<{ duplicate: boolean; order: Order | null }>(tenantId, 'WhatsApp', (data) => {
    let phone = '';
    try {
      phone = normalizePhone(m.from);
    } catch {
      /* a foreign number cannot belong to a shop */
    }
    const shop = data.retailers.find((r) => r.phone === phone);
    const { items, unclear } = shop && m.isText ? parseForWorkspace(data, m.text) : { items: [], unclear: [] };
    const message: InboundMessage = {
      id: `msg_${sha256(m.id).slice(0, 32)}`, from: m.from, retailerId: shop?.id ?? null, text: m.text, at: m.at, orderId: null,
      status: !shop ? 'unknown_sender' : items.length && !unclear.length ? 'ordered' : 'needs_review',
      note: unclear.length ? `Not understood: ${unclear.join('; ')}`.slice(0, 400) : '',
    };
    return {
      command: 'ingestMessage',
      input: { message, items },
      outbox: (r: { duplicate: boolean; order: Order | null }) =>
        r.duplicate ? [] : [{ id: `reply_${message.id}`, topic: 'whatsapp.text', payload: { to: m.from, body: replyText(data, shop?.shopName, r.order, unclear) } }],
    };
  });
  await activeOps.processed('whatsapp', tenantId, m.id);
  kickOutbox();
}

function replyText(data: WsData, shop: string | undefined, order: Order | null, unclear: string[]): string {
  const from = data.tenant.companyName;
  if (!shop) return `Namaste from ${from}. This number is not registered with us yet. Please call ${data.tenant.phone} to get started.`;
  const example = 'You can write, for example: "10 pack Cinthol soap, 5 Dabur honey".';
  if (!order) return `Namaste ${shop}. We could not read an order in that message, so our team will check it. ${example}`;
  const lines = order.items.map((i) => `• ${data.products.find((p) => p.id === i.productId)?.name} × ${i.qty}`).join('\n');
  return `Thank you, ${shop}. Order ${order.number} received:\n${lines}\nTotal ${formatInr(order.total)}\n\n${from} will confirm it shortly.${unclear.length ? `\n\nWe could not understand: ${unclear.join('; ')}. Our team will check.` : ''}`;
}

/* --------------------------------- Jobs --------------------------------- */

const permanentIfClientError = (err: unknown): never => {
  if (err instanceof UpstreamError && !err.retryable) throw new PermanentError(err.message);
  throw err;
};
onTopic('whatsapp.text', async (job) => {
  const c = await credsFor(job.tenantId, 'whatsapp');
  if (!c) throw new PermanentError('WhatsApp is not connected');
  await whatsapp.sendText(c, String(job.payload.to), String(job.payload.body)).catch(permanentIfClientError);
});
onTopic('razorpay.cancel', async (job) => {
  const c = await credsFor(job.tenantId, 'razorpay');
  if (!c) return;
  await razorpay.cancelLink(c, String(job.payload.linkId)).catch((err) => {
    // Already paid, expired or cancelled: nothing left to cancel.
    if (err instanceof UpstreamError && err.status === 400) return;
    throw err;
  });
});
