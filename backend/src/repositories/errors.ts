import type { Response } from 'express';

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
  console.error('[api] Unhandled route error:', err);
  return res.status(500).json({ error: 'Internal server error' });
}

