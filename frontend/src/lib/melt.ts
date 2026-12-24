import { flushSync } from 'react-dom';
import { reducedMotion } from '../components/ScrollEffects';

interface Melting {
  ready: Promise<void>;
  finished: Promise<void>;
  skipTransition(): void;
}
/** Taking a picture of the old page may not hold anybody up. A device that needs longer than this gets none. */
const TOO_LONG = 140;
let tooSlow = false;
let now: Melting | null = null;

/** Changes something on the whole page: the old picture melts into the new one. Where the browser cannot do that, it just changes. */
export function melt(change: () => void): void {
  const start = (document as Document & { startViewTransition?: (change: () => void) => Melting }).startViewTransition;
  if (!start || tooSlow || reducedMotion() || document.visibilityState !== 'visible') return change();
  now?.skipTransition();
  const asked = performance.now();
  const mine = start.call(document, () => {
    tooSlow = performance.now() - asked > TOO_LONG;
    flushSync(change);
  });
  now = mine;
  // One that was skipped has still changed the page.
  mine.ready.catch(() => undefined);
  mine.finished.catch(() => undefined).then(() => now === mine && (now = null));
}

/** During those few moments the browser gives every click to the page as a whole. It goes on to what is really there. */
if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    if (!now || e.target !== document.documentElement || !e.isTrusted) return;
    now.skipTransition();
    (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.click?.();
  });
}
