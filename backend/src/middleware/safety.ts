import { randomUUID } from 'node:crypto';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import cors from 'cors';
import type { Express, NextFunction, Request, RequestHandler, Response } from 'express';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { logger, requestContext } from '../lib/logger';
import { captureError } from '../lib/monitoring';

/** Express 4 ignores rejected promises from handlers, which would end the process. This catches them. */
export const safe =
  (h: (req: Request, res: Response, next: NextFunction) => unknown): RequestHandler =>
  (req, res, next) => {
    Promise.resolve()
      .then(() => h(req, res, next))
      .catch(next);
  };

declare global {
  namespace Express {
    interface Request {
      rawBody?: Buffer;
    }
  }
}

const lag = monitorEventLoopDelay({ resolution: 20 });
lag.enable();
let recentLagMs = 0;
setInterval(() => {
  recentLagMs = lag.percentile(90) / 1e6;
  lag.reset();
}, 2000).unref();
export const eventLoopLagMs = () => Math.round(recentLagMs);

export function installSafety(app: Express): void {
  // Render puts one proxy in front of us. Without this every visitor shares one IP, so one
  // person's failed logins would lock everybody out.
  app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS ?? 1));
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    const given = req.get('x-request-id');
    const requestId = given && /^[\w-]{8,64}$/.test(given) ? given : randomUUID();
    res.setHeader('X-Request-Id', requestId);
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      const line = { method: req.method, path: req.originalUrl.split('?')[0], status: res.statusCode, ms: Math.round(ms), requestId };
      if (res.statusCode >= 500) logger.error(line, 'request failed');
      else if (ms > 2000) logger.warn(line, 'slow request');
      else logger.debug(line, 'request');
    });
    requestContext.run({ requestId }, next);
  });

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

  const allowed = (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  app.use(cors({ origin: allowed.length ? allowed : true, exposedHeaders: ['X-Request-Id', 'ETag', 'X-Session'], maxAge: 86400 }));

  // Shed load before the event loop drowns: a fast 503 is recoverable, a hung server is not.
  const maxLag = Number(process.env.MAX_EVENT_LOOP_LAG_MS || 1500);
  app.use((req, res, next) => {
    if (recentLagMs > maxLag && !req.path.startsWith('/api/health') && !req.path.startsWith('/api/webhooks')) {
      res.setHeader('Retry-After', '3');
      return res.status(503).json({ error: 'The server is busy. Please try again in a few seconds.' });
    }
    return next();
  });

  app.use(
    '/api',
    rateLimit({
      windowMs: 60_000,
      max: Number(process.env.API_RATE_LIMIT_MAX || 300),
      standardHeaders: true,
      legacyHeaders: false,
      skip: (req) => req.path === '/health' || req.path === '/ready' || req.path.startsWith('/webhooks/'),
      message: { error: 'Too many requests. Please slow down and try again in a minute.' },
    })
  );
  app.use('/api/webhooks', rateLimit({ windowMs: 60_000, max: 1200, standardHeaders: false, legacyHeaders: false }));

  // Webhook signatures cover the exact bytes sent, so keep them.
  app.use(express.json({ limit: '1mb', verify: (req, _res, buf) => { if ((req as Request).originalUrl.startsWith('/api/webhooks/')) (req as Request).rawBody = buf; } }));
}

export function installErrorHandler(app: Express): void {
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    const status = (err as { status?: number; statusCode?: number }).status ?? (err as { statusCode?: number }).statusCode;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return res.status(status).json({ error: status === 413 ? 'That request is too large' : status === 400 ? 'That request could not be read' : (err as Error).message });
    }
    captureError(err, 'express', { path: req.path });
    return res.status(500).json({ error: 'Something went wrong on our side. Please try again.', requestId: res.getHeader('X-Request-Id') });
  });
}
