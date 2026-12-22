/**
 * Decides what should answer an owner's question. Common questions are answered straight from live data
 * at no cost; only open-ended ones go to a paid language model. The classifier is multinomial naive
 * Bayes over words and word pairs: it learns in under a millisecond at start-up and needs no service.
 */
export type Route = 'stock' | 'dues' | 'staff' | 'forecast' | 'data' | 'policy';

const EXAMPLES: Record<Route, string[]> = {
  stock: ['what is low on stock', 'which products are running out', 'show low stock items', 'what should i worry about in the godown', 'stock kam hai kya', 'kaunsa maal khatam ho raha hai', 'items below reorder level', 'out of stock products', 'how much stock is left', 'inventory shortage list', 'which items are finished'],
  dues: ['who owes me money', 'pending payments', 'which shops have not paid', 'overdue bills', 'outstanding dues by shop', 'kiska paisa baki hai', 'kitna udhaar hai', 'total outstanding amount', 'show unpaid invoices', 'who is late in paying', 'collection pending from shops', 'how much money is stuck in the market'],
  staff: ['what is my staff doing', 'who is present today', 'staff attendance today', 'open tasks per person', 'who has pending work', 'how many deliveries does ravi have', 'team workload', 'aaj kaun aaya hai', 'which staff did not check in', 'staff ka kaam', 'who is free right now'],
  forecast: ['what should i order next week', 'demand forecast', 'how much soap will sell next month', 'what to reorder from the manufacturer', 'predict sales for next week', 'kitna maal mangwana chahiye', 'future demand', 'suggest purchase quantity', 'when will the stock finish', 'which products will sell more'],
  data: ['top 5 shops by sales this month', 'total sales last week', 'average order value', 'compare sales of june and july', 'how many orders did we get yesterday', 'best selling product this month', 'sales by area', 'profit by product', 'number of new shops added', 'which shop ordered the most honey', 'list all orders above 50000', 'total expenses by category', 'count of delivered orders'],
  policy: ['what is the return policy', 'how do i handle damaged goods', 'what are the storage rules', 'explain the credit exception process', 'how does batch return work', 'what is the procedure for a short shipment', 'how should medicines be stored', 'what does the policy say about expired stock', 'rules for prepaid shops', 'how many exceptions are allowed', 'write a message to a shop', 'explain gst to me'],
};
const STOP = new Set(['the', 'a', 'an', 'is', 'are', 'of', 'to', 'in', 'for', 'my', 'me', 'i', 'and', 'on', 'at', 'it', 'do', 'does', 'did', 'have', 'has', 'show', 'please', 'hai', 'ka', 'ki', 'ke']);

function tokens(q: string): string[] {
  const words = q.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)).map((w) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w));
  return [...words, ...words.slice(1).map((w, i) => `${words[i]}_${w}`)];
}

const routes = Object.keys(EXAMPLES) as Route[];
const counts = new Map<Route, Map<string, number>>();
const totals = new Map<Route, number>();
const vocab = new Set<string>();
for (const r of routes) {
  const m = new Map<string, number>();
  let n = 0;
  for (const e of EXAMPLES[r]) for (const t of tokens(e)) { m.set(t, (m.get(t) || 0) + 1); vocab.add(t); n += 1; }
  counts.set(r, m);
  totals.set(r, n);
}

export function routeQuestion(q: string): { route: Route; confidence: number } {
  const known = tokens(q).filter((t) => vocab.has(t));
  // Nothing recognised: let the general assistant try rather than guess.
  if (!known.length) return { route: 'policy', confidence: 0 };
  const alpha = 0.4;
  const logp = routes.map((r) => known.reduce((s, t) => s + Math.log(((counts.get(r) as Map<string, number>).get(t) || 0) + alpha) - Math.log((totals.get(r) as number) + alpha * vocab.size), 0));
  const max = Math.max(...logp);
  const exp = logp.map((v) => Math.exp(v - max));
  const z = exp.reduce((a, b) => a + b, 0);
  const i = exp.indexOf(Math.max(...exp));
  return { route: routes[i], confidence: Math.round((exp[i] / z) * 100) / 100 };
}
