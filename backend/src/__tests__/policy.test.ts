import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { answerFromPolicy, smallTalk } from '../services/policy';
import { app } from '../server';

describe('assistant without paid AI', () => {
  it('greets instead of failing', () => {
    for (const q of ['hi', 'Hello!', 'namaste ji', 'thanks', 'what can you do?']) expect(smallTalk(q), q).not.toBeNull();
    expect(smallTalk('hi what is the return policy')).toBeNull();
  });
  it('finds the right document, in English and Hinglish', () => {
    const cases: [string, string][] = [
      ['what is the return policy?', 'Return'], ['a shop got broken items, what now', 'Return'], ['maal toota hua aaya', 'Return'], ['how many days for a credit note', 'Return'],
      ['how should I store ORS', 'Storage'], ['medicine kaise rakhna hai', 'Storage'], ['what discount for old stock', 'Storage'],
      ['why is my order held', 'Payment'], ['how many exceptions are allowed', 'Payment'], ['shop crossed its credit limit', 'Payment'],
      ['truck brought less quantity than ordered', 'Goods Receipt'], ['short shipment', 'Goods Receipt'],
    ];
    const wrong = cases.filter(([q, s]) => !answerFromPolicy(q).citations[0]?.section.includes(s));
    expect(wrong).toEqual([]);
  });
  it('says so when the documents do not cover it', () => {
    for (const q of ['who won the cricket match', 'what is the capital of France', 'zxqv']) expect(answerFromPolicy(q)).toMatchObject({ grounded: false, citations: [] });
  });
});

describe('cost safety', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  it('visitors never trigger paid AI, even when it is on', async () => {
    vi.stubEnv('ASSISTANT_KEY', 'k');
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    const r = await request(app).post('/api/assistant/ask').send({ question: 'return policy' });
    expect(r.body.grounded).toBe(true);
    expect(f).not.toHaveBeenCalled();
  });
  it('makes no paid call when switched off, and stops at the daily limit when on', async () => {
    const { callMl } = await import('../lib/mlService');
    const f = vi.fn(async () => new Response('{}'));
    vi.stubGlobal('fetch', f);
    await expect(callMl('tnt_1', '/x', {})).rejects.toThrow('switched off');
    vi.stubEnv('ASSISTANT_KEY', 'k');
    vi.stubEnv('LLM_DAILY_MAX', '2');
    await callMl('tnt_1', '/x', {});
    await callMl('tnt_1', '/x', {});
    await expect(callMl('tnt_1', '/x', {})).rejects.toThrow('Daily limit');
    expect(f).toHaveBeenCalledTimes(2);
  });
});
