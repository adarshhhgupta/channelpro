import type { Response } from 'express';
import { captureError } from '../lib/monitoring';

export class AppError extends Error {
  readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.name = this.constructor.name;
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super(404, message);
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super(400, message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string) {
    super(403, message);
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(409, message);
  }
}

export class InsufficientStockError extends ConflictError {
  constructor(sku: string, requested: number, available: number) {
    super(`Insufficient stock for SKU ${sku}: requested ${requested}, available ${available}`);
  }
}

export function handleRouteError(res: Response, err: unknown): Response {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ error: err.message });
  }
  // Database busy, restarting or out of connections: tell the client to retry rather than "our bug".
  if (isTransientDbError(err)) {
    captureError(err, 'database');
    res.setHeader('Retry-After', '5');
    return res.status(503).json({ error: 'The database is busy. Please try again in a few seconds.' });
  }
  captureError(err, 'route', { path: res.req?.path });
  return res.status(500).json({ error: 'Internal server error' });
}


const TRANSIENT_CODES = new Set(['57P01', '57P02', '57P03', '53300', '55P03', '57014', '40001', '40P01', '08000', '08003', '08006', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN']);
export function isTransientDbError(err: unknown): boolean {
  const e = err as { code?: string; message?: string };
  return Boolean(e?.code && TRANSIENT_CODES.has(e.code)) || /timeout exceeded when trying to connect|Connection terminated|Query read timeout/i.test(e?.message || '');
}
