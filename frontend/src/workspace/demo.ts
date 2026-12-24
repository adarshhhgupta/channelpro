import { ApiError, wsApi } from './api';
import { wakeServer } from '../lib/wake';
import { istDate, type WsCommand, type WsData } from './engine';
import { type DemoVisit, playStep, sampleCompany, visitCompany } from './sample';

/**
 * One visitor's live demo. It runs here in the browser with the same rules as the real app, so it opens at
 * once, belongs to this visitor alone, and is still there after a reload. Every day starts with a new one.
 */

const KEY = 'channelpro-demo';
const today = () => istDate(new Date().toISOString());
const begin = (): DemoVisit => ({ id: Array.from({ length: 20 }, () => Math.floor(Math.random() * 36).toString(36)).join(''), from: new Date().toISOString(), steps: [] });
const play = (v: DemoVisit): WsData => v.steps.reduce((data, step, n) => playStep(data, step, n).data, sampleCompany(v.from, visitCompany(v.id)));

function saved(): DemoVisit | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null') as DemoVisit | null;
    return v && istDate(v.from) === today() ? v : null;
  } catch {
    return null;
  }
}

let visit: DemoVisit;
let data: WsData;
const watchers = new Set<() => void>();
function open(v: DemoVisit | null): void {
  try {
    visit = v || begin();
    data = play(visit);
  } catch {
    // Saved before the rules changed: such a visit cannot be played any more.
    visit = begin();
    data = play(visit);
  }
}
function changed(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(visit));
  } catch {
    /* storage blocked: the visit lasts until the tab is closed */
  }
  watchers.forEach((w) => w());
}
// The same demo in another tab, say as the shop beside the owner: what happens there shows here at once.
window.addEventListener('storage', (e) => {
  if (e.key !== KEY || !data) return;
  open(saved());
  watchers.forEach((w) => w());
});

export const demo = {
  /** The whole sample company as it is now. A new object after every change. */
  data(): WsData {
    if (!data) open(saved());
    return data;
  },
  watch(w: () => void): () => void {
    watchers.add(w);
    return () => void watchers.delete(w);
  },
  /** Does something as one of the people. Throws what the rules say against it. */
  act(who: string, name: WsCommand, body: unknown): unknown {
    const step = { who, at: new Date().toISOString(), name, body };
    const done = playStep(demo.data(), step, visit.steps.length);
    data = done.data;
    visit = { ...visit, steps: [...visit.steps, step] };
    changed();
    return done.result;
  },
  startOver(): void {
    open(null);
    changed();
  },
  /** For the few pages that need the server: brings it to the same point and gives a login for the owner there. */
  async login(): Promise<string> {
    if (!(await wakeServer())) throw new ApiError(0, 'Cannot reach ChannelPro. Check your internet connection and try again.');
    return wsApi.openVisit(visit);
  },
};
