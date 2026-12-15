import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildReceivablesReport,
  buildUpiLink,
  evaluateBatch,
  forecastSku,
  holtForecast,
  parseOrderMessage,
  priceLineWithClearance,
  suggestReorder,
} from '../engines/insights.engine';

const DAY = 86_400_000;
const NOW = new Date('2026-12-15T10:00:00Z');

const CATALOG = [
  { sku: 'GC-SOAP-75G', name: 'Cinthol Original Soap 75g (Pack of 4)' },
  { sku: 'GC-HIT-400ML', name: 'Godrej Kala HIT Mosquito Spray 400ml' },
  { sku: 'CH-ORSL-200ML', name: 'Cipla ORS Apple Flavor 200ml Liquid' },
  { sku: 'CH-NICO-4MG', name: 'Nicotex Mint Chewing Gum 4mg (9s)' },
  { sku: 'DB-HONEY-500G', name: 'Dabur 100% Pure Honey 500g Squeeze Bottle' },
];

describe('insights engine', () => {
  it('stays identical to the frontend mirror', () => {
    const backend = fs.readFileSync(path.resolve(__dirname, '../engines/insights.engine.ts'), 'utf8');
    const frontend = fs.readFileSync(path.resolve(__dirname, '../../../frontend/src/lib/insights.engine.ts'), 'utf8');
    expect(frontend).toBe(backend);
  });

  it('Holt forecast follows a linear trend', () => {
    const fit = holtForecast([10, 20, 30, 40, 50, 60], 3, 0.8, 0.8);
    expect(fit.forecast[0]).toBeGreaterThanOrEqual(66);
    expect(fit.forecast[0]).toBeLessThanOrEqual(74);
    expect(fit.forecast[2]).toBeGreaterThan(fit.forecast[0]);
  });

  it('uses real order history when there is enough of it', () => {
    const events = Array.from({ length: 10 }, (_, i) => ({ date: new Date(NOW.getTime() - i * 7 * DAY - DAY), quantity: 50 }));
    const fc = forecastSku({ sku: 'X', events, now: NOW });
    expect(fc.source).toBe('orders');
    expect(fc.history.slice(-10).every((v) => v === 50)).toBe(true);
    expect(fc.avgWeeklyForecast).toBeGreaterThan(40);
    expect(fc.backtest.mape).not.toBeNull();
  });

  it('labels sparse history as synthetic demo data, deterministically', () => {
    const a = forecastSku({ sku: 'SKU-1', events: [], now: NOW, fallbackWeeklyBaseline: 40 });
    const b = forecastSku({ sku: 'SKU-1', events: [], now: NOW, fallbackWeeklyBaseline: 40 });
    expect(a.source).toBe('synthetic-demo');
    expect(a.history).toEqual(b.history);
  });

  it('suggests a case-rounded reorder only at or below the reorder point', () => {
    const low = suggestReorder({ sku: 'X', currentStock: 45, onOrder: 0, reorderPoint: 80, safetyStock: 20, leadTimeDays: 7, avgWeeklyForecast: 70 });
    expect(low.needsReorder).toBe(true);
    expect(low.suggestedQty % 10).toBe(0);
    expect(low.availablePosition + low.suggestedQty).toBeGreaterThanOrEqual(low.targetStock);

    const covered = suggestReorder({ sku: 'X', currentStock: 45, onOrder: 200, reorderPoint: 80, safetyStock: 20, leadTimeDays: 7, avgWeeklyForecast: 70 });
    expect(covered.needsReorder).toBe(false);
    expect(covered.suggestedQty).toBe(0);
  });

  it('discounts aging and near-expiry batches, larger rule wins', () => {
    const aging = evaluateBatch({ id: 'b', sku: 'X', quantity: 10, receivedDate: new Date(NOW.getTime() - 65 * DAY) }, undefined, NOW);
    expect(aging.discountPercent).toBe(12);
    const expiring = evaluateBatch(
      { id: 'b', sku: 'X', quantity: 10, receivedDate: new Date(NOW.getTime() - 5 * DAY), expiryDate: new Date(NOW.getTime() + 20 * DAY) },
      undefined,
      NOW
    );
    expect(expiring.discountPercent).toBe(25);
    const expired = evaluateBatch(
      { id: 'b', sku: 'X', quantity: 10, receivedDate: new Date(NOW.getTime() - 400 * DAY), expiryDate: new Date(NOW.getTime() - DAY) },
      undefined,
      NOW
    );
    expect(expired.discountPercent).toBe(0);
  });

  it('prices only the units drawn from discounted batches', () => {
    const line = priceLineWithClearance({
      sku: 'GC-HIT-400ML',
      quantity: 50,
      listUnitPrice: 230,
      now: NOW,
      batches: [{ id: 'old', sku: 'GC-HIT-400ML', quantity: 45, receivedDate: new Date(NOW.getTime() - 65 * DAY), expiryDate: new Date(NOW.getTime() + 500 * DAY) }],
    });
    // 45 units at 12% off (₹202.40) + 5 units at list (₹230)
    expect(line.subtotalPaise).toBe(45 * 20240 + 5 * 23000);
    expect(line.discountedUnits).toBe(45);
    expect(line.savingsPaise).toBe(45 * 2760);
  });

  it('buckets unpaid invoices by days past due and picks reminder tiers', () => {
    const report = buildReceivablesReport(
      [
        { id: 'A', retailerId: 'r1', retailerName: 'R1', amount: 1000, status: 'overdue', dueDate: '2026-10-01' },
        { id: 'B', retailerId: 'r1', retailerName: 'R1', amount: 500, status: 'pending', dueDate: '2026-12-25' },
        { id: 'C', retailerId: 'r2', retailerName: 'R2', amount: 250, status: 'pending', dueDate: '2026-12-05' },
        { id: 'D', retailerId: 'r2', retailerName: 'R2', amount: 999, status: 'paid', dueDate: '2026-01-01' },
      ],
      NOW
    );
    expect(report.totalOutstanding).toBe(1750);
    expect(report.totals['61_90']).toBe(1000);
    expect(report.totals.not_due).toBe(500);
    expect(report.totals['1_30']).toBe(250);
    expect(report.invoices.find((i) => i.id === 'A')?.reminderTier).toBe('final');
    expect(report.invoices.find((i) => i.id === 'C')?.reminderTier).toBe('gentle');
    expect(report.invoices.find((i) => i.id === 'B')?.reminderTier).toBe('none');
    expect(report.byRetailer[0].retailerId).toBe('r1');
  });

  it('builds a standard UPI deep link', () => {
    const link = buildUpiLink({ payeeVpa: 'demo@example', payeeName: 'Shree Ganesh', amount: 1234.5, invoiceId: 'INV-1' });
    expect(link).toBe('upi://pay?pa=demo%40example&pn=Shree%20Ganesh&am=1234.50&cu=INR&tn=Invoice%20INV-1&tr=INV-1');
  });

  it('parses Hinglish WhatsApp orders and ignores pack sizes as quantities', () => {
    const parsed = parseOrderMessage('Bhai 20 cinthol soap, 2 dozen hit 400ml aur 50 ORS bhejo kal tak', CATALOG);
    expect(parsed.lines.map((l) => [l.sku, l.quantity])).toEqual([
      ['GC-SOAP-75G', 20],
      ['GC-HIT-400ML', 24],
      ['CH-ORSL-200ML', 50],
    ]);
    expect(parsed.needsReviewCount).toBe(0);
  });

  it('flags unknown products for review instead of guessing', () => {
    const parsed = parseOrderMessage('honey x15\nnicotex gum - 10 strips\n5 boxes of dettol', CATALOG);
    expect(parsed.lines[0]).toMatchObject({ sku: 'DB-HONEY-500G', quantity: 15 });
    expect(parsed.lines[1]).toMatchObject({ sku: 'CH-NICO-4MG', quantity: 10 });
    expect(parsed.lines[2]).toMatchObject({ sku: null, quantity: 5 });
    expect(parsed.needsReviewCount).toBe(1);
  });

  it('tolerates small typos', () => {
    const parsed = parseOrderMessage('30 cinthl soap', CATALOG);
    expect(parsed.lines[0].sku).toBe('GC-SOAP-75G');
  });
});
