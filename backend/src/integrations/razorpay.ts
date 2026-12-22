import { CircuitBreaker } from '../lib/resilience';
import { httpJson } from './http';

/** Razorpay Payment Links: a hosted page, so card and UPI details never touch our servers. */
export interface RazorpayCreds {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
}
export interface RzpPayment {
  payment_id?: string;
  id?: string;
  amount: number | string;
  status: string;
  currency?: string;
}
export interface RzpLink {
  id: string;
  short_url: string;
  status: 'created' | 'partially_paid' | 'expired' | 'cancelled' | 'paid';
  amount: number;
  payments?: RzpPayment[] | null;
}

const BASE = process.env.RAZORPAY_API_URL || 'https://api.razorpay.com/v1';
const breaker = new CircuitBreaker('Razorpay');
const headers = (c: RazorpayCreds) => ({ 'Content-Type': 'application/json', Authorization: `Basic ${Buffer.from(`${c.keyId}:${c.keySecret}`).toString('base64')}` });

export const razorpay = {
  verify: (c: RazorpayCreds) => httpJson(breaker, `${BASE}/payments?count=1`, { headers: headers(c) }),
  createLink: (c: RazorpayCreds, input: { amount: number; reference: string; description: string; name: string; phone: string; callbackUrl: string }) =>
    httpJson<RzpLink>(breaker, `${BASE}/payment_links`, {
      method: 'POST',
      headers: headers(c),
      body: JSON.stringify({
        amount: input.amount,
        currency: 'INR',
        reference_id: input.reference,
        description: input.description,
        customer: { name: input.name, contact: `+91${input.phone}` },
        notify: { sms: false, email: false },
        callback_url: input.callbackUrl,
        callback_method: 'get',
      }),
    }),
  getLink: (c: RazorpayCreds, id: string) => httpJson<RzpLink>(breaker, `${BASE}/payment_links/${encodeURIComponent(id)}`, { headers: headers(c) }),
  cancelLink: (c: RazorpayCreds, id: string) => httpJson<RzpLink>(breaker, `${BASE}/payment_links/${encodeURIComponent(id)}/cancel`, { method: 'POST', headers: headers(c) }),
};
