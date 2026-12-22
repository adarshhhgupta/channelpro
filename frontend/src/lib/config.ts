// Public addresses. A published build must never fall back to localhost: it would work only on the
// developer's own computer. VITE_* settings still win when they are set.
const pick = (set: string | undefined, live: string, local: string) => (set || (import.meta.env.PROD ? live : local)).replace(/\/+$/, '');

export const API_BASE = pick(import.meta.env.VITE_API_URL, 'https://channelpro-backend.onrender.com', 'http://localhost:5000');
export const ML_BASE = pick(import.meta.env.VITE_ML_SERVICE_URL, 'https://channelpro-ml.onrender.com', 'http://localhost:8000');
