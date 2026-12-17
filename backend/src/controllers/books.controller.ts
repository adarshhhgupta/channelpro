import { Request, Response } from 'express';
import {
  BooksCommandName,
  BooksReportName,
  WAREHOUSE_COMMANDS,
  WAREHOUSE_REPORTS,
} from '../engines/accounts.engine';
import { ForbiddenError, handleRouteError, NotFoundError } from '../repositories/errors';
import { runBooksCommand, runBooksReport } from '../services/books.service';

const COMMANDS = new Set<BooksCommandName>([
  'receipt',
  'adjustAdvance',
  'payment',
  'creditNote',
  'debitNote',
  'journal',
  'stockTransfer',
  'stockWriteOff',
  'cancel',
  'periodLock',
  'company',
  'party',
  'item',
  'godown',
  'costCentre',
  'tagOrder',
  'importItems',
  'importParties',
  'bankConfirm',
]);

const REPORTS = new Set<BooksReportName>([
  'overview',
  'dayBook',
  'voucher',
  'trialBalance',
  'ledger',
  'billwise',
  'creditControl',
  'creditCheck',
  'gst',
  'stock',
  'costCentres',
  'masters',
  'audit',
  'bankMatch',
  'tallyXml',
  'dayBookCsv',
]);

function actorOf(req: Request): string {
  const role = req.user?.role === 'warehouse_staff' ? 'Warehouse' : req.user?.role === 'distributor' ? 'Distributor' : req.user?.role || 'user';
  return `${req.user?.email || req.user?.id || 'unknown'} (${role})`;
}

function allowed(req: Request, name: string, warehouseList: readonly string[]): void {
  if (req.user?.role === 'distributor') return;
  if (req.user?.role === 'warehouse_staff' && warehouseList.includes(name)) return;
  throw new ForbiddenError('Only the distributor can use this part of the books');
}

/** GET /api/books/reports/:name (query string) and POST for large inputs such as a bank statement. */
export const booksReport = async (req: Request, res: Response) => {
  try {
    const name = req.params.name as BooksReportName;
    if (!REPORTS.has(name)) throw new NotFoundError(`Unknown report ${name}`);
    allowed(req, name, WAREHOUSE_REPORTS);
    const params = { ...(req.query as Record<string, unknown>), ...(req.method === 'POST' && req.body && typeof req.body === 'object' ? req.body : {}) };
    const result = await runBooksReport(name, params);
    if (name === 'tallyXml') {
      res.setHeader('Content-Disposition', 'attachment; filename="channelpro-tally-vouchers.xml"');
      return res.type('application/xml').send(result as string);
    }
    if (name === 'dayBookCsv') {
      res.setHeader('Content-Disposition', 'attachment; filename="channelpro-day-book.csv"');
      return res.type('text/csv').send(result as string);
    }
    return res.json(result);
  } catch (err) {
    return handleRouteError(res, err);
  }
};

/** POST /api/books/commands/:name */
export const booksCommand = async (req: Request, res: Response) => {
  try {
    const name = req.params.name as BooksCommandName;
    if (!COMMANDS.has(name)) throw new NotFoundError(`Unknown command ${name}`);
    allowed(req, name, WAREHOUSE_COMMANDS);
    const out = await runBooksCommand(name, req.body, actorOf(req));
    const dryRun = Boolean(req.body && (req.body as { dryRun?: boolean }).dryRun);
    const importErrors = (out.result as { errors?: unknown[] } | null)?.errors;
    const status = dryRun ? 200 : Array.isArray(importErrors) && importErrors.length > 0 ? 422 : 201;
    return res.status(status).json({ result: out.result, effects: out.effects.map((e) => e.kind) });
  } catch (err) {
    return handleRouteError(res, err);
  }
};
