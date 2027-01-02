---
name: audit
description: Monthly health check of ChannelPro covering packages, leaked keys, unused code and slow requests.
---

1. Packages: `npm audit` in `backend` and `frontend`. Fix, then run the `check-all` skill.
2. Keys: search the full git history for live keys, database links and deploy hook links. Only `.env.example` files may be tracked.
3. Unused code: `npx knip` in each folder. `compute.worker.ts` and `public/sw.js` are used at runtime, so keep them.
4. Speed: time the main `/api/ws` requests with a sample account on a local server. Look into anything over 500 ms.

Report what was found before making large changes.
