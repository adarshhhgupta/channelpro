import { CircuitBreaker } from '../lib/resilience';
import { httpJson } from './http';

/** Meta's WhatsApp Business Cloud API. */
export interface WhatsAppCreds {
  phoneNumberId: string;
  accessToken: string;
  appSecret: string;
  verifyToken: string;
}
export interface InboundText {
  id: string;
  from: string;
  at: string;
  text: string;
  isText: boolean;
}

const BASE = process.env.WHATSAPP_API_URL || `https://graph.facebook.com/${process.env.WHATSAPP_API_VERSION || 'v23.0'}`;
const breaker = new CircuitBreaker('WhatsApp');
const headers = (c: WhatsAppCreds) => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${c.accessToken}` });

export const whatsapp = {
  verify: (c: WhatsAppCreds) => httpJson<{ display_phone_number?: string; verified_name?: string }>(breaker, `${BASE}/${encodeURIComponent(c.phoneNumberId)}?fields=display_phone_number,verified_name`, { headers: headers(c) }),
  sendText: (c: WhatsAppCreds, to: string, body: string) =>
    httpJson(breaker, `${BASE}/${encodeURIComponent(c.phoneNumberId)}/messages`, {
      method: 'POST',
      headers: headers(c),
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: body.slice(0, 4000) } }),
    }),
};

/** Pulls the messages meant for this phone number out of a webhook body. Ignores delivery receipts. */
export function inboundMessages(body: unknown, phoneNumberId: string): InboundText[] {
  const out: InboundText[] = [];
  const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
  for (const e of list((body as any)?.entry)) {
    for (const ch of list(e?.changes)) {
      if (String(ch?.value?.metadata?.phone_number_id) !== phoneNumberId) continue;
      for (const m of list(ch.value.messages)) {
        if (typeof m?.id !== 'string' || !/^\d{8,15}$/.test(String(m.from))) continue;
        const isText = m.type === 'text' && typeof m.text?.body === 'string';
        const secs = Number(m.timestamp);
        out.push({ id: m.id, from: String(m.from), at: new Date(secs > 0 ? secs * 1000 : Date.now()).toISOString(), text: isText ? m.text.body.slice(0, 1500) : `[${String(m.type || 'message').slice(0, 20)}]`, isText });
      }
    }
  }
  return out;
}
