/**
 * Answers policy questions from the documents themselves: no language model, no cost, no outside
 * service. BM25 ranks the passages, and the reply quotes the passage, so it cannot make anything up.
 */
export interface PolicyAnswer {
  answer: string;
  grounded: boolean;
  citations: { source: string; section: string }[];
}

/** Sample policies, the same ones ml_service gives the language model. */
const DOCS = [
  {
    source: 'Distributor Policy Manual 2026.pdf',
    section: 'Return & Exchange Policy',
    text: 'Godrej Consumer Products damaged goods policy: Retailers may report damaged units within 72 hours of delivery. Damaged units with verified batch numbers are batch-shipped back to Godrej warehouse every Friday. Credit notes are issued to distributor within 5 working days of batch receipt.',
  },
  {
    source: 'Pharma Storage SOP v4.pdf',
    section: 'Temperature & Aging Storage Rules',
    text: 'Cipla Health storage guidelines: ORS and Nicotex products must be stored in cool dry area below 25°C. Stock aging past 60 days must trigger automated promotional coupons (12% off) to clear inventory before reaching 75% of total shelf life.',
  },
  {
    source: 'ChannelPro Operational Guidelines.pdf',
    section: 'Payment Gated Dispatch Protocol',
    text: 'Payment Gate Protocol: Orders from prepaid retailers remain in Held status until payment proof is verified. Credit limit breaches require explicit Exception Approval by a Distributor Manager with recorded rationale. Maximum 2 exception overrides allowed per retailer per quarter.',
  },
  {
    source: 'Warehouse SOP 2026.pdf',
    section: 'Goods Receipt Discrepancy Protocol',
    text: 'Inbound Goods Receipt Protocol: Warehouse staff must verify physical count against Manufacturer PO. Any short shipment or discrepancy must be logged immediately on the Goods Receipt screen. Stock Ledger IN entry will only record actual physically verified received quantity.',
  },
];

/** Words people use, English and Hinglish, mapped to the words in the documents. */
const SAME: Record<string, string> = {
  return: 'return exchange', refund: 'return credit note', wapas: 'return', vapas: 'return', broken: 'damaged', toota: 'damaged', tuta: 'damaged', kharab: 'damaged', defective: 'damaged', exchange: 'exchange', replace: 'exchange',
  store: 'stored storage', keep: 'stored', rakhna: 'stored', cold: 'cool temperature', temp: 'temperature', thanda: 'cool', medicine: 'pharma storage', dawai: 'pharma storage', expiry: 'shelf aging', expired: 'shelf aging', old: 'aging', purana: 'aging', discount: 'coupons off',
  credit: 'credit', udhaar: 'credit', limit: 'limit breaches', advance: 'prepaid', dispatch: 'dispatch', hold: 'held', stuck: 'held', override: 'exception overrides', approve: 'approval',
  short: 'short shipment discrepancy', missing: 'short discrepancy', less: 'short discrepancy', kam: 'short discrepancy', receive: 'receipt inbound', truck: 'inbound shipment', count: 'count physical', mismatch: 'discrepancy',
};
const STOP = new Set('a an the is are was be of to in on at for my me i we you it do does did can how what when who which where why and or if with from by this that should must will within only any all per please tell about there their have has kya hai ka ki ke ko se mein kaise karna kare policy rule rules process'.split(' '));
const stem = (w: string) => (w.length > 4 ? w.replace(/(ments?|ing|ed|es|s|e)$/, '') : w);
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w));
const STEMMED = new Map(Object.entries(SAME).map(([k, v]) => [stem(k), v]));

const INDEX = DOCS.map((d) => {
  const terms = words(`${d.section} ${d.section} ${d.text}`).map(stem);
  const tf = new Map<string, number>();
  for (const t of terms) tf.set(t, (tf.get(t) || 0) + 1);
  return { d, tf, len: terms.length };
});
const AVG = INDEX.reduce((t, x) => t + x.len, 0) / INDEX.length;
const idf = (t: string) => {
  const n = INDEX.filter((x) => x.tf.has(t)).length;
  return Math.log(1 + (INDEX.length - n + 0.5) / (n + 0.5));
};

const HELP = 'You can ask about returns and damaged goods, how to store medicines, credit limits and held orders, or short deliveries.';

export function smallTalk(q: string): PolicyAnswer | null {
  const t = q.toLowerCase().replace(/[^a-z\s]/g, '').replace(/\s+/g, ' ').trim();
  const say = (answer: string) => ({ answer, grounded: false, citations: [] });
  if (/^(hi+|hello+|hey+|namaste|namaskar|good (morning|afternoon|evening))( (there|sir|madam|ji|bhai|bhaiya|team))?$/.test(t)) return say(`Hello! ${HELP}`);
  if (/^(ok |okay )?(thanks?|thank you|thx|dhanyavad|shukriya)( .{0,20})?$/.test(t)) return say("You're welcome!");
  if (/^(help|what can you do|who are you|what do you know|kya kar sakte ho)$/.test(t)) return say(`I'm ChannelPro's assistant. ${HELP}`);
  return null;
}

export function answerFromPolicy(q: string): PolicyAnswer {
  const query = new Set(words(q).flatMap((w) => [stem(w), ...(STEMMED.get(stem(w)) || '').split(' ').filter(Boolean).map(stem)]));
  const ranked = INDEX.map((x) => {
    let score = 0;
    for (const t of query) {
      const f = x.tf.get(t) || 0;
      score += (idf(t) * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * x.len) / AVG));
    }
    return { ...x, score };
  }).sort((a, b) => b.score - a.score);
  if (ranked[0].score < 1) return { answer: `I could not find that in the policy documents, so I won't guess. ${HELP}`, grounded: false, citations: [] };
  const { d } = ranked[0];
  return { answer: d.text, grounded: true, citations: [{ source: d.source, section: d.section }] };
}
