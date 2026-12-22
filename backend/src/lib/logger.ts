import { AsyncLocalStorage } from 'node:async_hooks';
import pino from 'pino';

/** Per-request context, so every log line written while handling a request carries its id. */
export const requestContext = new AsyncLocalStorage<{ requestId: string; tenantId?: string }>();

export const logger = pino({
  level: process.env.LOG_LEVEL || (process.env.VITEST ? 'silent' : 'info'),
  base: { service: 'channelpro-backend', commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7) },
  redact: { paths: ['*.password', '*.pin', '*.token', '*.accessToken', '*.keySecret', '*.webhookSecret', '*.appSecret', 'req.headers.authorization'], censor: '[redacted]' },
  mixin: () => requestContext.getStore() ?? {},
});
