// Public addresses. A published build must never fall back to localhost: it would work only on the
// developer's own computer. VITE_* settings still win when they are set.
// `npm run live` opens the site on this computer with the live server behind it, `npm run dev` with a test copy.
const LIVE = import.meta.env.PROD || import.meta.env.MODE === 'live';
const pick = (set: string | undefined, live: string, local: string) => (set || (LIVE ? live : local)).replace(/\/+$/, '');

export const API_BASE = pick(import.meta.env.VITE_API_URL, 'https://channelpro-backend.onrender.com', 'http://localhost:5000');

/** The live accounts, seen from this computer. */
export const LIVE_FROM_HERE = LIVE && !import.meta.env.PROD;
/** What this browser remembers of the live accounts and of the test copy stays apart. */
export const apart = (key: string) => (LIVE_FROM_HERE ? `${key}-live` : key);
