import { PoolClient } from 'pg';
import type {
  ExceptionRequest,
  GoodsReceipt,
  Order,
  ReturnRequest,
  StockMovement,
  UserRecord,
  UserRole,
} from '../db';
import {
  AllocationCandidate,
  AllocationResult,
  AllocationStrategy,
  computeScarceAllocation,
} from '../engines/allocation.engine';
import { DEFAULT_DISCOUNT_RULES, DiscountRule, priceLineWithClearance } from '../engines/insights.engine';
import { formatRupees, fromPaise, toPaise, toPgNumeric } from '../lib/money';
import { checkDbHealth, query, withTransaction } from '../lib/pg';
import {
  ConflictError,
  InsufficientStockError,
  NotFoundError,
  ValidationError,
} from './errors';
import type {
  AccountingSourceData,
  ProductUpsertInput,
  RetailerUpsertInput,
  ApproveExceptionResult,
  BillingResponse,
  ChannelProStore,
  ConfirmReceiptResult,
  CreatePurchaseOrderInput,
  CreditNoteRecord,
  DemandEventRecord,
  FulfilmentStatus,
  InvoiceRecord,
  ManufacturerPORecord,
  ManufacturerRecord,
  OrdersQueryInput,
  PayInvoiceResult,
  PlaceOrderInput,
  ProductWithStatus,
  ProfitLossResponse,
  ReturnBatchRecord,
  StockBatchRecord,
  StockLedgerResponse,
  StoreHealth,
  StoreMode,
} from './store';

/**
 * Single source of truth notes:
 * - Credit balances: `retailers.outstanding_balance` and `credit_ledger.outstanding_balance`
 *   are updated atomically together inside every credit-mutating transaction, with
 *   `credit_ledger.available_credit` stored as a generated column (`credit_limit - outstanding_balance`).
 * - Stock balances: `SUM(stock_batches.quantity)` per SKU is canonical on-hand stock;
 *   `stock_movements` is the append-only audit ledger.
 */
export class PgChannelProStore implements ChannelProStore {
  readonly mode: StoreMode = 'postgres';

  async healthCheck(): Promise<StoreHealth> {
    try {
      await checkDbHealth();
      return { mode: 'postgres', ok: true };
    } catch (err) {
      return {
        mode: 'postgres',
        ok: false,
        error: err instanceof Error ? err.message : 'Unknown database error',
      };
    }
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const res = await query<{
      id: string;
      name: string;
      email: string;
      password_hash: string;
      role: UserRole;
      retailer_id: string | null;
      manufacturer_id: string | null;
      is_demo: boolean;
    }>(
      `SELECT id, name, email, password_hash, role, retailer_id, manufacturer_id, is_demo
       FROM users
       WHERE LOWER(email) = LOWER($1)
       LIMIT 1`,
      [email.trim()]
    );
    if (res.rowCount === 0) return null;
    const row = res.rows[0];
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      passwordHash: row.password_hash,
      role: row.role,
      retailerId: row.retailer_id || undefined,
      manufacturerId: row.manufacturer_id || undefined,
      isDemo: Boolean(row.is_demo),
    };
  }

  async findDemoUserByRole(role: UserRole): Promise<UserRecord | null> {
    const res = await query<{
      id: string;
      name: string;
      email: string;
      password_hash: string;
      role: UserRole;
      retailer_id: string | null;
      manufacturer_id: string | null;
      is_demo: boolean;
    }>(
      `SELECT id, name, email, password_hash, role, retailer_id, manufacturer_id, is_demo
       FROM users
       WHERE role = $1 AND is_demo = TRUE
       ORDER BY created_at ASC
       LIMIT 1`,
      [role]
    );
    if (res.rowCount === 0) return null;
    const row = res.rows[0];
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      passwordHash: row.password_hash,
      role: row.role,
      retailerId: row.retailer_id || undefined,
      manufacturerId: row.manufacturer_id || undefined,
      isDemo: Boolean(row.is_demo),
    };
  }

  private async nextSeq(client: PoolClient, seqName: string): Promise<number> {
    const res = await client.query<{ val: string }>(`SELECT nextval($1) AS val`, [seqName]);
    return parseInt(res.rows[0].val, 10);
  }

  private async syncCreditBalance(
    client: PoolClient,
    retailerId: string,
    creditLimitPaise: number,
    newOutstandingPaise: number
  ): Promise<void> {
    const numericOutstanding = toPgNumeric(newOutstandingPaise);
    const numericLimit = toPgNumeric(creditLimitPaise);

    await client.query(
      `UPDATE retailers SET outstanding_balance = $1::numeric WHERE id = $2`,
      [numericOutstanding, retailerId]
    );

    await client.query(
      `INSERT INTO credit_ledger (retailer_id, credit_limit, outstanding_balance, last_updated)
       VALUES ($1, $2::numeric, $3::numeric, CURRENT_TIMESTAMP)
       ON CONFLICT (retailer_id) DO UPDATE
       SET credit_limit = EXCLUDED.credit_limit,
           outstanding_balance = EXCLUDED.outstanding_balance,
           last_updated = CURRENT_TIMESTAMP`,
      [retailerId, numericLimit, numericOutstanding]
    );
  }

  /**
   * Lock product + batches, verify sufficient stock, deduct FEFO (earliest expiry first),
   * and append an OUT stock_movements row. Must run inside an active transaction.
   */
  private async deductStockFefo(
    client: PoolClient,
    sku: string,
    qty: number,
    referenceId: string,
    referenceLabel: string
  ): Promise<number> {
    const prodRes = await client.query<{ sku: string }>(
      `SELECT sku FROM products WHERE sku = $1 FOR UPDATE`,
      [sku]
    );
    if (prodRes.rowCount === 0) {
      throw new NotFoundError(`Product SKU not found: ${sku}`);
    }

    const batchRes = await client.query<{ id: string; quantity: number }>(
      `SELECT id, quantity
       FROM stock_batches
       WHERE sku = $1 AND quantity > 0
       ORDER BY expiry_date ASC NULLS LAST, received_date ASC, id ASC
       FOR UPDATE`,
      [sku]
    );

    const available = batchRes.rows.reduce((sum, b) => sum + Number(b.quantity), 0);
    if (available < qty) {
      throw new InsufficientStockError(sku, qty, available);
    }

    let remaining = qty;
    for (const batch of batchRes.rows) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, Number(batch.quantity));
      await client.query(`UPDATE stock_batches SET quantity = quantity - $1 WHERE id = $2`, [
        take,
        batch.id,
      ]);
      remaining -= take;
    }

    const newBalance = available - qty;
    const movSeq = await this.nextSeq(client, 'stock_movement_seq');
    const movId = `sm_${movSeq}`;

    await client.query(
      `INSERT INTO stock_movements (id, sku, type, delta, balance_after, reference_type, reference_id, reference_label)
       VALUES ($1, $2, 'OUT', $3, $4, 'order', $5, $6)`,
      [movId, sku, -qty, newBalance, referenceId, referenceLabel]
    );

    return newBalance;
  }

  async getOrders(queryInput: OrdersQueryInput): Promise<Order[]> {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (queryInput.role === 'retailer' && queryInput.retailerId) {
      params.push(queryInput.retailerId);
      conditions.push(`o.retailer_id = $${params.length}`);
    }

    if (queryInput.filter === 'cleared' || queryInput.filter === 'approved') {
      conditions.push(`o.status IN ('approved', 'dispatched', 'delivered')`);
    } else if (queryInput.filter === 'held') {
      conditions.push(`o.status = 'held'`);
    } else if (queryInput.filter === 'blocked') {
      conditions.push(`o.status = 'held' AND (o.hold_reason ILIKE '%Credit Limit%' OR o.hold_reason ILIKE 'Credit Hold%')`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const ordersRes = await query<{
      id: string;
      retailer_id: string;
      retailer_name: string;
      status: Order['status'];
      payment_mode: string;
      total_amount: string;
      hold_reason: string | null;
      created_at: Date;
    }>(
      `SELECT o.id, o.retailer_id, r.name AS retailer_name, o.status, o.payment_mode,
              o.total_amount, o.hold_reason, o.created_at
       FROM orders o
       JOIN retailers r ON r.id = o.retailer_id
       ${whereClause}
       ORDER BY o.created_at DESC`,
      params
    );

    if (ordersRes.rows.length === 0) return [];

    const orderIds = ordersRes.rows.map((o) => o.id);
    const itemsRes = await query<{
      order_id: string;
      sku: string;
      requested_qty: number;
      allocated_qty: number;
      unit_price: string;
    }>(
      `SELECT order_id, sku, requested_qty, allocated_qty, unit_price
       FROM order_items
       WHERE order_id = ANY($1::varchar[])`,
      [orderIds]
    );

    const itemsByOrder = new Map<string, Order['items']>();
    for (const item of itemsRes.rows) {
      const list = itemsByOrder.get(item.order_id) || [];
      list.push({
        sku: item.sku,
        requestedQty: Number(item.requested_qty),
        allocatedQty: Number(item.allocated_qty),
        unitPrice: fromPaise(toPaise(item.unit_price)),
      });
      itemsByOrder.set(item.order_id, list);
    }

    return ordersRes.rows.map((row) => ({
      id: row.id,
      retailerId: row.retailer_id,
      retailerName: row.retailer_name,
      status: row.status,
      paymentMode: row.payment_mode,
      totalAmount: fromPaise(toPaise(row.total_amount)),
      holdReason: row.hold_reason || undefined,
      createdAt: new Date(row.created_at).toISOString(),
      items: itemsByOrder.get(row.id) || [],
    }));
  }

  async placeOrder(input: PlaceOrderInput): Promise<Order> {
    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new ValidationError('Order must contain at least one item');
    }

    return withTransaction(async (client) => {
      const retRes = await client.query<{
        id: string;
        name: string;
        payment_mode: string;
        credit_limit: string;
        outstanding_balance: string;
      }>(
        `SELECT id, name, payment_mode, credit_limit, outstanding_balance
         FROM retailers
         WHERE id = $1
         FOR UPDATE`,
        [input.retailerId]
      );

      if (retRes.rowCount === 0) {
        throw new NotFoundError('Retailer not found');
      }
      const retailer = retRes.rows[0];

      // Lock credit_ledger if row exists
      const ledgerRes = await client.query<{
        credit_limit: string;
        outstanding_balance: string;
      }>(
        `SELECT credit_limit, outstanding_balance
         FROM credit_ledger
         WHERE retailer_id = $1
         FOR UPDATE`,
        [retailer.id]
      );

      const limitPaise =
        ledgerRes.rowCount && ledgerRes.rows[0]
          ? toPaise(ledgerRes.rows[0].credit_limit)
          : toPaise(retailer.credit_limit);
      const outstandingPaise =
        ledgerRes.rowCount && ledgerRes.rows[0]
          ? toPaise(ledgerRes.rows[0].outstanding_balance)
          : toPaise(retailer.outstanding_balance);

      // Lock every product row up front, in a fixed order. Inserting order_items
      // takes a key-share lock on products, so two concurrent orders for the same
      // SKU could otherwise deadlock when both later upgrade to FOR UPDATE.
      const skusToLock = [...new Set(input.items.map((i) => i?.sku).filter((s): s is string => typeof s === 'string'))].sort();
      if (skusToLock.length > 0) {
        await client.query(`SELECT sku FROM products WHERE sku = ANY($1::varchar[]) ORDER BY sku FOR UPDATE`, [skusToLock]);
      }

      let totalPaise = 0;
      const resolvedItems: {
        sku: string;
        requestedQty: number;
        unitPricePaise: number;
        subtotalPaise: number;
      }[] = [];

      for (const item of input.items) {
        if (!item.sku || !Number.isInteger(item.quantity) || item.quantity <= 0) {
          throw new ValidationError('Each order item requires a valid sku and positive integer quantity');
        }

        const prodRes = await client.query<{ sku: string; unit_price: string }>(
          `SELECT sku, unit_price FROM products WHERE sku = $1`,
          [item.sku]
        );
        if (prodRes.rowCount === 0) {
          throw new NotFoundError(`Product SKU not found: ${item.sku}`);
        }
        let unitPricePaise = toPaise(prodRes.rows[0].unit_price);
        let subtotalPaise = unitPricePaise * item.quantity;
        if (input.applyClearance) {
          const batchRes = await client.query<{
            id: string;
            quantity: number;
            received_date: Date;
            expiry_date: Date | null;
          }>(
            `SELECT id, quantity, received_date, expiry_date FROM stock_batches WHERE sku = $1 AND quantity > 0`,
            [item.sku]
          );
          const rules = await this.loadDiscountRules(client);
          const priced = priceLineWithClearance({
            sku: item.sku,
            quantity: item.quantity,
            listUnitPrice: fromPaise(unitPricePaise),
            rules,
            batches: batchRes.rows.map((b) => ({
              id: b.id,
              sku: item.sku,
              quantity: Number(b.quantity),
              receivedDate: b.received_date,
              expiryDate: b.expiry_date,
            })),
          });
          unitPricePaise = priced.effectiveUnitPricePaise;
          subtotalPaise = priced.subtotalPaise;
        }
        totalPaise += subtotalPaise;
        resolvedItems.push({
          sku: item.sku,
          requestedQty: item.quantity,
          unitPricePaise,
          subtotalPaise,
        });
      }

      const effectiveMode = input.paymentMode || retailer.payment_mode;
      let status: Order['status'] = 'placed';
      let holdReason: string | undefined;

      if (effectiveMode === 'prepaid-only') {
        status = 'held';
        holdReason = 'Prepaid terms: Awaiting payment confirmation';
      } else if (effectiveMode === 'credit-limit') {
        const projectedPaise = outstandingPaise + totalPaise;
        if (projectedPaise > limitPaise) {
          status = 'held';
          holdReason = `Credit Limit Exceeded (Limit: ₹${formatRupees(limitPaise)}, Projected: ₹${formatRupees(projectedPaise)})`;
        } else if (input.creditHoldReason) {
          status = 'held';
          holdReason = input.creditHoldReason;
        } else {
          status = 'approved';
          await this.syncCreditBalance(client, retailer.id, limitPaise, projectedPaise);
        }
      } else if (input.creditHoldReason) {
        status = 'held';
        holdReason = input.creditHoldReason;
      } else {
        status = 'approved';
      }

      const ordSeq = await this.nextSeq(client, 'order_seq');
      const orderId = `PO-${ordSeq}`;

      const ordInsert = await client.query<{ created_at: Date }>(
        `INSERT INTO orders (id, retailer_id, status, payment_mode, total_amount, hold_reason)
         VALUES ($1, $2, $3, $4, $5::numeric, $6)
         RETURNING created_at`,
        [orderId, retailer.id, status, effectiveMode, toPgNumeric(totalPaise), holdReason || null]
      );

      const orderItemsOutput: Order['items'] = [];
      for (let idx = 0; idx < resolvedItems.length; idx++) {
        const item = resolvedItems[idx];
        const allocatedQty = status === 'approved' ? item.requestedQty : 0;
        await client.query(
          `INSERT INTO order_items (id, order_id, sku, requested_qty, allocated_qty, unit_price, subtotal)
           VALUES ($1, $2, $3, $4, $5, $6::numeric, $7::numeric)`,
          [
            `${orderId}_item_${idx + 1}`,
            orderId,
            item.sku,
            item.requestedQty,
            allocatedQty,
            toPgNumeric(item.unitPricePaise),
            toPgNumeric(item.subtotalPaise),
          ]
        );

        orderItemsOutput.push({
          sku: item.sku,
          requestedQty: item.requestedQty,
          allocatedQty,
          unitPrice: fromPaise(item.unitPricePaise),
        });
      }

      // Generate invoice in the same transaction
      const invSeq = await this.nextSeq(client, 'invoice_seq');
      const invoiceId = `INV-${invSeq}`;
      await client.query(
        `INSERT INTO invoices (id, order_id, retailer_id, amount, status, due_date)
         VALUES ($1, $2, $3, $4::numeric, 'pending', CURRENT_DATE + INTERVAL '15 days')`,
        [invoiceId, orderId, retailer.id, toPgNumeric(totalPaise)]
      );

      if (status === 'approved') {
        for (const item of resolvedItems) {
          await this.deductStockFefo(
            client,
            item.sku,
            item.requestedQty,
            orderId,
            `Dispatch for Order ${orderId} (${retailer.name})`
          );
        }
      }

      return {
        id: orderId,
        retailerId: retailer.id,
        retailerName: retailer.name,
        status,
        paymentMode: effectiveMode,
        totalAmount: fromPaise(totalPaise),
        holdReason,
        createdAt: new Date(ordInsert.rows[0].created_at).toISOString(),
        items: orderItemsOutput,
      };
    });
  }

  async getExceptions(): Promise<ExceptionRequest[]> {
    const res = await query<{
      id: string;
      order_id: string;
      retailer_id: string;
      retailer_name: string;
      requested_by: string;
      reason: string;
      amount: string;
      status: ExceptionRequest['status'];
      approved_by: string | null;
      approved_at: Date | null;
      created_at: Date;
    }>(
      `SELECT e.id, e.order_id, e.retailer_id, r.name AS retailer_name, e.requested_by,
              e.reason, e.amount, e.status, e.approved_by, e.approved_at, e.created_at
       FROM exceptions e
       JOIN retailers r ON r.id = e.retailer_id
       ORDER BY e.created_at DESC`
    );

    return res.rows.map((row) => ({
      id: row.id,
      orderId: row.order_id,
      retailerId: row.retailer_id,
      retailerName: row.retailer_name,
      requestedBy: row.requested_by,
      reason: row.reason,
      amount: fromPaise(toPaise(row.amount)),
      status: row.status,
      approvedBy: row.approved_by || undefined,
      approvedAt: row.approved_at ? new Date(row.approved_at).toISOString() : undefined,
      createdAt: new Date(row.created_at).toISOString(),
    }));
  }

  async requestException(input: {
    orderId: string;
    requestedBy?: string;
    reason: string;
  }): Promise<ExceptionRequest> {
    if (!input.reason || input.reason.trim().length < 10) {
      throw new ValidationError(
        'A valid mandatory reason (min 10 characters) is required for exception requests'
      );
    }

    const cleanReason = input.reason.trim();

    return withTransaction(async (client) => {
      const ordRes = await client.query<{
        id: string;
        retailer_id: string;
        retailer_name: string;
        total_amount: string;
      }>(
        `SELECT o.id, o.retailer_id, r.name AS retailer_name, o.total_amount
         FROM orders o
         JOIN retailers r ON r.id = o.retailer_id
         WHERE o.id = $1
         FOR UPDATE OF o`,
        [input.orderId]
      );

      if (ordRes.rowCount === 0) {
        throw new NotFoundError('Order not found');
      }

      const order = ordRes.rows[0];
      const exSeq = await this.nextSeq(client, 'exception_seq');
      const exId = `EX-${exSeq}`;
      const requestedBy = input.requestedBy || 'Retailer Staff';

      const exRes = await client.query<{ created_at: Date }>(
        `INSERT INTO exceptions (id, order_id, retailer_id, requested_by, reason, amount, status)
         VALUES ($1, $2, $3, $4, $5, $6::numeric, 'pending')
         RETURNING created_at`,
        [exId, order.id, order.retailer_id, requestedBy, cleanReason, order.total_amount]
      );

      await client.query(`UPDATE orders SET hold_reason = $1 WHERE id = $2`, [
        `Exception Pending Review: ${cleanReason}`,
        order.id,
      ]);

      return {
        id: exId,
        orderId: order.id,
        retailerId: order.retailer_id,
        retailerName: order.retailer_name,
        requestedBy,
        reason: cleanReason,
        amount: fromPaise(toPaise(order.total_amount)),
        status: 'pending',
        createdAt: new Date(exRes.rows[0].created_at).toISOString(),
      };
    });
  }

  async approveException(input: {
    exceptionId: string;
    approvedBy?: string;
  }): Promise<ApproveExceptionResult> {
    return withTransaction(async (client) => {
      const exRes = await client.query<{
        id: string;
        order_id: string;
        retailer_id: string;
        retailer_name: string;
        requested_by: string;
        reason: string;
        amount: string;
        status: ExceptionRequest['status'];
        created_at: Date;
      }>(
        `SELECT e.id, e.order_id, e.retailer_id, r.name AS retailer_name, e.requested_by,
                e.reason, e.amount, e.status, e.created_at
         FROM exceptions e
         JOIN retailers r ON r.id = e.retailer_id
         WHERE e.id = $1
         FOR UPDATE OF e`,
        [input.exceptionId]
      );

      if (exRes.rowCount === 0) {
        throw new NotFoundError('Exception request not found');
      }

      const ex = exRes.rows[0];
      if (ex.status !== 'pending') {
        throw new ConflictError(`Exception request already ${ex.status}`);
      }

      const approver = input.approvedBy || 'Distributor Manager';
      const exUpdate = await client.query<{ approved_at: Date }>(
        `UPDATE exceptions
         SET status = 'approved', approved_by = $1, approved_at = CURRENT_TIMESTAMP
         WHERE id = $2
         RETURNING approved_at`,
        [approver, ex.id]
      );

      const ordRes = await client.query<{
        id: string;
        retailer_id: string;
        status: Order['status'];
        payment_mode: string;
        total_amount: string;
        created_at: Date;
      }>(
        `SELECT id, retailer_id, status, payment_mode, total_amount, created_at
         FROM orders
         WHERE id = $1
         FOR UPDATE`,
        [ex.order_id]
      );

      let updatedOrder: Order | undefined;

      if (ordRes.rowCount && ordRes.rows[0]) {
        const orderRow = ordRes.rows[0];
        if (orderRow.status === 'held' || orderRow.status === 'placed' || orderRow.status === 'payment_check') {
          if (orderRow.payment_mode === 'credit-limit') {
            const retRes = await client.query<{
              credit_limit: string;
              outstanding_balance: string;
            }>(
              `SELECT credit_limit, outstanding_balance
               FROM retailers
               WHERE id = $1
               FOR UPDATE`,
              [orderRow.retailer_id]
            );
            if (retRes.rowCount && retRes.rows[0]) {
              const limitPaise = toPaise(retRes.rows[0].credit_limit);
              const nextOutPaise =
                toPaise(retRes.rows[0].outstanding_balance) + toPaise(orderRow.total_amount);
              await this.syncCreditBalance(client, orderRow.retailer_id, limitPaise, nextOutPaise);
            }
          }

          await client.query(
            `UPDATE orders SET status = 'approved', hold_reason = NULL WHERE id = $1`,
            [orderRow.id]
          );
          await client.query(
            `UPDATE order_items SET allocated_qty = requested_qty WHERE order_id = $1`,
            [orderRow.id]
          );
        }

        const itemsRes = await client.query<{
          sku: string;
          requested_qty: number;
          unit_price: string;
        }>(
          `SELECT sku, requested_qty, unit_price FROM order_items WHERE order_id = $1`,
          [orderRow.id]
        );

        const itemsOut: Order['items'] = [];
        for (const item of itemsRes.rows) {
          if (orderRow.status === 'held' || orderRow.status === 'placed' || orderRow.status === 'payment_check') {
            await this.deductStockFefo(
              client,
              item.sku,
              Number(item.requested_qty),
              orderRow.id,
              `Exception Override Approved: Dispatch ${orderRow.id} (${ex.retailer_name})`
            );
          }
          itemsOut.push({
            sku: item.sku,
            requestedQty: Number(item.requested_qty),
            allocatedQty: Number(item.requested_qty),
            unitPrice: fromPaise(toPaise(item.unit_price)),
          });
        }

        updatedOrder = {
          id: orderRow.id,
          retailerId: orderRow.retailer_id,
          retailerName: ex.retailer_name,
          status: 'approved',
          paymentMode: orderRow.payment_mode,
          totalAmount: fromPaise(toPaise(orderRow.total_amount)),
          createdAt: new Date(orderRow.created_at).toISOString(),
          items: itemsOut,
        };
      }

      return {
        exception: {
          id: ex.id,
          orderId: ex.order_id,
          retailerId: ex.retailer_id,
          retailerName: ex.retailer_name,
          requestedBy: ex.requested_by,
          reason: ex.reason,
          amount: fromPaise(toPaise(ex.amount)),
          status: 'approved',
          approvedBy: approver,
          approvedAt: new Date(exUpdate.rows[0].approved_at).toISOString(),
          createdAt: new Date(ex.created_at).toISOString(),
        },
        order: updatedOrder,
      };
    });
  }

  async declineException(input: {
    exceptionId: string;
    declinedBy?: string;
  }): Promise<ExceptionRequest> {
    return withTransaction(async (client) => {
      const exRes = await client.query<{
        id: string;
        order_id: string;
        retailer_id: string;
        retailer_name: string;
        requested_by: string;
        reason: string;
        amount: string;
        status: ExceptionRequest['status'];
        created_at: Date;
      }>(
        `SELECT e.id, e.order_id, e.retailer_id, r.name AS retailer_name, e.requested_by,
                e.reason, e.amount, e.status, e.created_at
         FROM exceptions e
         JOIN retailers r ON r.id = e.retailer_id
         WHERE e.id = $1
         FOR UPDATE OF e`,
        [input.exceptionId]
      );

      if (exRes.rowCount === 0) {
        throw new NotFoundError('Exception request not found');
      }

      const ex = exRes.rows[0];
      if (ex.status !== 'pending') {
        throw new ConflictError(`Exception request already ${ex.status}`);
      }

      const decliner = input.declinedBy || 'Distributor Manager';
      const upd = await client.query<{ approved_at: Date }>(
        `UPDATE exceptions
         SET status = 'declined', approved_by = $1, approved_at = CURRENT_TIMESTAMP
         WHERE id = $2
         RETURNING approved_at`,
        [decliner, ex.id]
      );

      return {
        id: ex.id,
        orderId: ex.order_id,
        retailerId: ex.retailer_id,
        retailerName: ex.retailer_name,
        requestedBy: ex.requested_by,
        reason: ex.reason,
        amount: fromPaise(toPaise(ex.amount)),
        status: 'declined',
        approvedBy: decliner,
        approvedAt: new Date(upd.rows[0].approved_at).toISOString(),
        createdAt: new Date(ex.created_at).toISOString(),
      };
    });
  }

  async getProducts(): Promise<ProductWithStatus[]> {
    const res = await query<{
      sku: string;
      name: string;
      category: string;
      manufacturer_id: string;
      unit_price: string;
      cost_price: string;
      reorder_point: number;
      safety_stock: number;
      unit_of_measure: string;
      current_stock: string;
    }>(
      `SELECT p.sku, p.name, p.category, p.manufacturer_id, p.unit_price, p.cost_price,
              p.reorder_point, p.safety_stock, p.unit_of_measure,
              COALESCE(SUM(sb.quantity), 0) AS current_stock
       FROM products p
       LEFT JOIN stock_batches sb ON sb.sku = p.sku
       GROUP BY p.sku
       ORDER BY p.sku ASC`
    );

    return res.rows.map((p) => {
      const currentStock = Number(p.current_stock);
      const reorderPoint = Number(p.reorder_point);
      const isBelowRop = currentStock <= reorderPoint;
      return {
        sku: p.sku,
        name: p.name,
        category: p.category,
        manufacturerId: p.manufacturer_id,
        unitPrice: fromPaise(toPaise(p.unit_price)),
        costPrice: fromPaise(toPaise(p.cost_price)),
        reorderPoint,
        safetyStock: Number(p.safety_stock),
        unitOfMeasure: p.unit_of_measure,
        currentStock,
        status: isBelowRop ? 'below_reorder' : 'healthy',
        statusPill: isBelowRop ? 'insufficient · below reorder point' : 'sufficient',
      };
    });
  }

  async getStockLedger(sku?: string): Promise<StockLedgerResponse> {
    const params: unknown[] = [];
    const whereClause = sku ? (params.push(sku), `WHERE sku = $1`) : '';

    const movRes = await query<{
      id: string;
      sku: string;
      type: 'IN' | 'OUT';
      delta: number;
      balance_after: number;
      reference_type: StockMovement['referenceType'];
      reference_id: string;
      reference_label: string | null;
      created_at: Date;
    }>(
      `SELECT id, sku, type, delta, balance_after, reference_type, reference_id, reference_label, created_at
       FROM stock_movements
       ${whereClause}
       ORDER BY created_at DESC`,
      params
    );

    const thirtyDayRes = await query<{ in_total: string; out_total: string }>(
      `SELECT
         COALESCE(SUM(CASE WHEN type = 'IN' THEN delta ELSE 0 END), 0) AS in_total,
         COALESCE(SUM(CASE WHEN type = 'OUT' THEN ABS(delta) ELSE 0 END), 0) AS out_total
       FROM stock_movements
       WHERE created_at >= CURRENT_TIMESTAMP - INTERVAL '30 days'
       ${sku ? 'AND sku = $1' : ''}`,
      params
    );

    let productName = 'All System Products';
    if (sku) {
      const prodRes = await query<{ name: string }>(`SELECT name FROM products WHERE sku = $1`, [
        sku,
      ]);
      if (prodRes.rowCount && prodRes.rows[0]) {
        productName = prodRes.rows[0].name;
      }
    }

    const balRes = await query<{ balance: string }>(
      `SELECT COALESCE(SUM(quantity), 0) AS balance FROM stock_batches ${whereClause}`,
      params
    );

    return {
      sku: sku || 'ALL',
      productName,
      currentBalance: Number(balRes.rows[0]?.balance || 0),
      thirtyDayInTotal: Number(thirtyDayRes.rows[0]?.in_total || 0),
      thirtyDayOutTotal: Number(thirtyDayRes.rows[0]?.out_total || 0),
      movements: movRes.rows.map((m) => ({
        id: m.id,
        sku: m.sku,
        type: m.type,
        delta: Number(m.delta),
        balanceAfter: Number(m.balance_after),
        referenceType: m.reference_type,
        referenceId: m.reference_id,
        referenceLabel: m.reference_label || '',
        createdAt: new Date(m.created_at).toISOString(),
      })),
    };
  }

  async getGoodsReceipts(): Promise<GoodsReceipt[]> {
    const res = await query<{
      id: string;
      po_id: string;
      manufacturer_name: string;
      sku: string;
      ordered_qty: number;
      received_qty: number;
      discrepancy: number;
      status: GoodsReceipt['status'];
      verified_by: string | null;
      received_date: Date;
    }>(
      `SELECT gr.id, gr.po_id, m.name AS manufacturer_name, gr.sku, gr.ordered_qty,
              gr.received_qty, gr.discrepancy, gr.status, gr.verified_by, gr.received_date
       FROM goods_receipts gr
       JOIN purchase_orders po ON po.id = gr.po_id
       JOIN manufacturers m ON m.id = po.manufacturer_id
       ORDER BY gr.received_date DESC`
    );

    return res.rows.map((r) => ({
      id: r.id,
      poId: r.po_id,
      manufacturerName: r.manufacturer_name,
      sku: r.sku,
      orderedQty: Number(r.ordered_qty),
      receivedQty: Number(r.received_qty),
      discrepancy: Number(r.discrepancy),
      status: r.status,
      verifiedBy: r.verified_by || undefined,
      receivedDate: new Date(r.received_date).toISOString(),
    }));
  }

  async confirmGoodsReceipt(input: {
    receiptId: string;
    receivedQty: number;
    verifiedBy?: string;
  }): Promise<ConfirmReceiptResult> {
    const numericReceived = Number(input.receivedQty);
    if (!Number.isInteger(numericReceived) || numericReceived < 0) {
      throw new ValidationError('receivedQty must be a non-negative integer');
    }

    return withTransaction(async (client) => {
      const recRes = await client.query<{
        id: string;
        po_id: string;
        manufacturer_name: string;
        sku: string;
        ordered_qty: number;
        status: GoodsReceipt['status'];
        received_date: Date;
      }>(
        `SELECT gr.id, gr.po_id, m.name AS manufacturer_name, gr.sku, gr.ordered_qty, gr.status, gr.received_date
         FROM goods_receipts gr
         JOIN purchase_orders po ON po.id = gr.po_id
         JOIN manufacturers m ON m.id = po.manufacturer_id
         WHERE gr.id = $1
         FOR UPDATE OF gr`,
        [input.receiptId]
      );

      if (recRes.rowCount === 0) {
        throw new NotFoundError('Goods receipt entry not found');
      }

      const receipt = recRes.rows[0];
      if (receipt.status !== 'pending') {
        throw new ConflictError('Goods receipt already processed');
      }

      const discrepancy = numericReceived - Number(receipt.ordered_qty);
      const nextStatus: GoodsReceipt['status'] =
        discrepancy !== 0 ? 'discrepancy_flagged' : 'verified';
      const verifier = input.verifiedBy || 'Warehouse Staff';

      await client.query(
        `UPDATE goods_receipts
         SET received_qty = $1, discrepancy = $2, verified_by = $3, status = $4
         WHERE id = $5`,
        [numericReceived, discrepancy, verifier, nextStatus, receipt.id]
      );

      await client.query(`UPDATE purchase_orders SET status = 'verified' WHERE id = $1`, [
        receipt.po_id,
      ]);

      // Lock product row and compute current balance across batches
      await client.query(`SELECT sku FROM products WHERE sku = $1 FOR UPDATE`, [receipt.sku]);
      const balRes = await client.query<{ total: string }>(
        `SELECT COALESCE(SUM(quantity), 0) AS total FROM stock_batches WHERE sku = $1`,
        [receipt.sku]
      );
      const currentBalance = Number(balRes.rows[0].total);
      const newBalance = currentBalance + numericReceived;

      if (numericReceived > 0) {
        const batchSeq = await this.nextSeq(client, 'stock_batch_seq');
        await client.query(
          `INSERT INTO stock_batches (id, sku, quantity, received_date, expiry_date, source_goods_receipt_id)
           VALUES ($1, $2, $3, CURRENT_DATE, CURRENT_DATE + INTERVAL '365 days', $4)`,
          [`batch_${batchSeq}`, receipt.sku, numericReceived, receipt.id]
        );
      }

      const movSeq = await this.nextSeq(client, 'stock_movement_seq');
      await client.query(
        `INSERT INTO stock_movements (id, sku, type, delta, balance_after, reference_type, reference_id, reference_label)
         VALUES ($1, $2, 'IN', $3, $4, 'goods_receipt', $5, $6)`,
        [
          `sm_${movSeq}`,
          receipt.sku,
          numericReceived,
          newBalance,
          receipt.id,
          `Goods Receipt Verified (PO: ${receipt.po_id}) - ${receipt.manufacturer_name}`,
        ]
      );

      return {
        message:
          discrepancy !== 0
            ? `Goods receipt verified with discrepancy (${discrepancy > 0 ? '+' : ''}${discrepancy} units)`
            : 'Goods receipt verified successfully and added to stock ledger',
        receipt: {
          id: receipt.id,
          poId: receipt.po_id,
          manufacturerName: receipt.manufacturer_name,
          sku: receipt.sku,
          orderedQty: Number(receipt.ordered_qty),
          receivedQty: numericReceived,
          discrepancy,
          status: nextStatus,
          verifiedBy: verifier,
          receivedDate: new Date(receipt.received_date).toISOString(),
        },
        newBalance,
      };
    });
  }

  async getAllocationQueue(sku: string, strategy: AllocationStrategy): Promise<AllocationResult> {
    const balRes = await query<{ total: string }>(
      `SELECT COALESCE(SUM(quantity), 0) AS total FROM stock_batches WHERE sku = $1`,
      [sku]
    );
    const availableStock = Number(balRes.rows[0]?.total || 0);

    const candRes = await query<{
      order_id: string;
      retailer_name: string;
      tier: string;
      created_at: Date;
      requested_qty: number;
    }>(
      `SELECT o.id AS order_id, r.name AS retailer_name, r.tier, o.created_at, oi.requested_qty
       FROM orders o
       JOIN order_items oi ON oi.order_id = o.id
       JOIN retailers r ON r.id = o.retailer_id
       WHERE o.status IN ('placed', 'payment_check', 'held')
         AND oi.sku = $1`,
      [sku]
    );

    const candidates: AllocationCandidate[] = candRes.rows.map((row) => ({
      orderId: row.order_id,
      retailerName: row.retailer_name,
      retailerTier: row.tier,
      createdAt: new Date(row.created_at).toISOString(),
      requestedQty: Number(row.requested_qty),
    }));

    return computeScarceAllocation(sku, availableStock, candidates, strategy);
  }

  async getReturnRequests(): Promise<ReturnRequest[]> {
    const res = await query<{
      id: string;
      retailer_id: string;
      retailer_name: string;
      sku: string;
      quantity: number;
      reason: string;
      status: ReturnRequest['status'];
      reported_date: Date;
    }>(
      `SELECT rr.id, rr.retailer_id, r.name AS retailer_name, rr.sku, rr.quantity,
              rr.reason, rr.status, rr.reported_date
       FROM return_requests rr
       JOIN retailers r ON r.id = rr.retailer_id
       ORDER BY rr.reported_date DESC`
    );

    return res.rows.map((r) => ({
      id: r.id,
      retailerId: r.retailer_id,
      retailerName: r.retailer_name,
      sku: r.sku,
      quantity: Number(r.quantity),
      reason: r.reason,
      status: r.status,
      reportedDate: new Date(r.reported_date).toISOString(),
    }));
  }

  async createReturnRequest(input: {
    retailerId: string;
    sku: string;
    quantity: number;
    reason: string;
  }): Promise<ReturnRequest> {
    if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
      throw new ValidationError('Return quantity must be a positive integer');
    }

    return withTransaction(async (client) => {
      const retRes = await client.query<{ id: string; name: string }>(
        `SELECT id, name FROM retailers WHERE id = $1`,
        [input.retailerId]
      );
      if (retRes.rowCount === 0) throw new NotFoundError('Retailer not found');

      const prodRes = await client.query<{ sku: string }>(
        `SELECT sku FROM products WHERE sku = $1`,
        [input.sku]
      );
      if (prodRes.rowCount === 0) throw new NotFoundError('Product not found');

      const seq = await this.nextSeq(client, 'return_seq');
      const id = `RMA-${seq}`;
      const reason = (input.reason || 'Damaged goods reported').trim();

      const ins = await client.query<{ reported_date: Date }>(
        `INSERT INTO return_requests (id, retailer_id, sku, quantity, reason, status)
         VALUES ($1, $2, $3, $4, $5, 'reported')
         RETURNING reported_date`,
        [id, input.retailerId, input.sku, input.quantity, reason]
      );

      return {
        id,
        retailerId: input.retailerId,
        retailerName: retRes.rows[0].name,
        sku: input.sku,
        quantity: input.quantity,
        reason,
        status: 'reported',
        reportedDate: new Date(ins.rows[0].reported_date).toISOString(),
      };
    });
  }

  async verifyReturnRequest(id: string): Promise<ReturnRequest> {
    return withTransaction(async (client) => {
      const rrRes = await client.query<{
        id: string;
        retailer_id: string;
        retailer_name: string;
        sku: string;
        quantity: number;
        reason: string;
        status: ReturnRequest['status'];
        reported_date: Date;
      }>(
        `SELECT rr.id, rr.retailer_id, r.name AS retailer_name, rr.sku, rr.quantity,
                rr.reason, rr.status, rr.reported_date
         FROM return_requests rr
         JOIN retailers r ON r.id = rr.retailer_id
         WHERE rr.id = $1
         FOR UPDATE OF rr`,
        [id]
      );

      if (rrRes.rowCount === 0) throw new NotFoundError('Return request not found');
      const row = rrRes.rows[0];
      if (row.status !== 'reported') {
        throw new ConflictError(`Return request is already ${row.status}`);
      }

      await client.query(`UPDATE return_requests SET status = 'verified' WHERE id = $1`, [id]);

      return {
        id: row.id,
        retailerId: row.retailer_id,
        retailerName: row.retailer_name,
        sku: row.sku,
        quantity: Number(row.quantity),
        reason: row.reason,
        status: 'verified',
        reportedDate: new Date(row.reported_date).toISOString(),
      };
    });
  }

  async getReturnBatches(): Promise<{
    returnBatches: ReturnBatchRecord[];
    creditNotes: CreditNoteRecord[];
  }> {
    const batchesRes = await query<{
      id: string;
      manufacturer_id: string;
      manufacturer_name: string;
      item_count: number;
      total_value: string;
      status: ReturnBatchRecord['status'];
      shipped_date: Date | null;
      created_at: Date;
    }>(
      `SELECT rb.id, rb.manufacturer_id, m.name AS manufacturer_name, rb.item_count,
              rb.total_value, rb.status, rb.shipped_date, rb.created_at
       FROM return_batches rb
       JOIN manufacturers m ON m.id = rb.manufacturer_id
       ORDER BY rb.created_at DESC`
    );

    const cnRes = await query<{
      id: string;
      batch_id: string;
      manufacturer_id: string;
      manufacturer_name: string;
      amount: string;
      status: CreditNoteRecord['status'];
      issued_at: Date;
    }>(
      `SELECT cn.id, cn.batch_id, cn.manufacturer_id, m.name AS manufacturer_name,
              cn.amount, cn.status, cn.issued_at
       FROM credit_notes cn
       JOIN manufacturers m ON m.id = cn.manufacturer_id
       ORDER BY cn.issued_at DESC`
    );

    return {
      returnBatches: batchesRes.rows.map((b) => ({
        id: b.id,
        manufacturerId: b.manufacturer_id,
        manufacturerName: b.manufacturer_name,
        itemCount: Number(b.item_count),
        totalValue: fromPaise(toPaise(b.total_value)),
        status: b.status,
        shippedDate: b.shipped_date ? new Date(b.shipped_date).toISOString() : undefined,
        createdAt: new Date(b.created_at).toISOString(),
      })),
      creditNotes: cnRes.rows.map((c) => ({
        id: c.id,
        batchId: c.batch_id,
        manufacturerId: c.manufacturer_id,
        manufacturerName: c.manufacturer_name,
        amount: fromPaise(toPaise(c.amount)),
        status: c.status,
        issuedAt: new Date(c.issued_at).toISOString(),
      })),
    };
  }

  async batchReturns(
    manufacturerIdOrName: string
  ): Promise<{ batch: ReturnBatchRecord; batchedReturnIds: string[] }> {
    return withTransaction(async (client) => {
      const mfgRes = await client.query<{ id: string; name: string }>(
        `SELECT id, name FROM manufacturers WHERE id = $1 OR name ILIKE $2 LIMIT 1`,
        [manufacturerIdOrName, `%${manufacturerIdOrName}%`]
      );
      if (mfgRes.rowCount === 0) {
        throw new NotFoundError('Manufacturer not found');
      }
      const mfg = mfgRes.rows[0];

      const rrRes = await client.query<{
        id: string;
        quantity: number;
        unit_price: string;
      }>(
        `SELECT rr.id, rr.quantity, p.unit_price
         FROM return_requests rr
         JOIN products p ON p.sku = rr.sku
         WHERE rr.status = 'verified' AND p.manufacturer_id = $1
         FOR UPDATE OF rr`,
        [mfg.id]
      );

      if (rrRes.rowCount === 0) {
        throw new ValidationError('No verified returns found for this manufacturer');
      }

      let itemCount = 0;
      let totalPaise = 0;
      const returnIds: string[] = [];

      for (const row of rrRes.rows) {
        itemCount += Number(row.quantity);
        totalPaise += toPaise(row.unit_price) * Number(row.quantity);
        returnIds.push(row.id);
      }

      const seq = await this.nextSeq(client, 'return_batch_seq');
      const batchId = `RB-${seq}`;

      const batchIns = await client.query<{ created_at: Date }>(
        `INSERT INTO return_batches (id, manufacturer_id, item_count, total_value, status)
         VALUES ($1, $2, $3, $4::numeric, 'open')
         RETURNING created_at`,
        [batchId, mfg.id, itemCount, toPgNumeric(totalPaise)]
      );

      await client.query(
        `UPDATE return_requests SET status = 'batched', batch_id = $1 WHERE id = ANY($2::varchar[])`,
        [batchId, returnIds]
      );

      return {
        batch: {
          id: batchId,
          manufacturerId: mfg.id,
          manufacturerName: mfg.name,
          itemCount,
          totalValue: fromPaise(totalPaise),
          status: 'open',
          createdAt: new Date(batchIns.rows[0].created_at).toISOString(),
        },
        batchedReturnIds: returnIds,
      };
    });
  }

  async shipReturnBatch(batchId: string): Promise<ReturnBatchRecord> {
    return withTransaction(async (client) => {
      const rbRes = await client.query<{
        id: string;
        manufacturer_id: string;
        manufacturer_name: string;
        item_count: number;
        total_value: string;
        status: ReturnBatchRecord['status'];
        created_at: Date;
      }>(
        `SELECT rb.id, rb.manufacturer_id, m.name AS manufacturer_name, rb.item_count,
                rb.total_value, rb.status, rb.created_at
         FROM return_batches rb
         JOIN manufacturers m ON m.id = rb.manufacturer_id
         WHERE rb.id = $1
         FOR UPDATE OF rb`,
        [batchId]
      );

      if (rbRes.rowCount === 0) throw new NotFoundError('Return batch not found');
      const row = rbRes.rows[0];
      if (row.status !== 'open') {
        throw new ConflictError(`Return batch is already ${row.status}`);
      }

      const upd = await client.query<{ shipped_date: Date }>(
        `UPDATE return_batches SET status = 'shipped', shipped_date = CURRENT_TIMESTAMP WHERE id = $1 RETURNING shipped_date`,
        [batchId]
      );

      await client.query(`UPDATE return_requests SET status = 'shipped' WHERE batch_id = $1`, [
        batchId,
      ]);

      return {
        id: row.id,
        manufacturerId: row.manufacturer_id,
        manufacturerName: row.manufacturer_name,
        itemCount: Number(row.item_count),
        totalValue: fromPaise(toPaise(row.total_value)),
        status: 'shipped',
        shippedDate: new Date(upd.rows[0].shipped_date).toISOString(),
        createdAt: new Date(row.created_at).toISOString(),
      };
    });
  }

  async issueCreditNote(
    batchId: string
  ): Promise<{ creditNote: CreditNoteRecord; batch: ReturnBatchRecord }> {
    return withTransaction(async (client) => {
      const rbRes = await client.query<{
        id: string;
        manufacturer_id: string;
        manufacturer_name: string;
        item_count: number;
        total_value: string;
        status: ReturnBatchRecord['status'];
        shipped_date: Date | null;
        created_at: Date;
      }>(
        `SELECT rb.id, rb.manufacturer_id, m.name AS manufacturer_name, rb.item_count,
                rb.total_value, rb.status, rb.shipped_date, rb.created_at
         FROM return_batches rb
         JOIN manufacturers m ON m.id = rb.manufacturer_id
         WHERE rb.id = $1
         FOR UPDATE OF rb`,
        [batchId]
      );

      if (rbRes.rowCount === 0) throw new NotFoundError('Return batch not found');
      const row = rbRes.rows[0];
      if (row.status === 'reconciled') {
        throw new ConflictError('Credit note already issued for this batch');
      }

      const cnSeq = await this.nextSeq(client, 'credit_note_seq');
      const cnId = `CN-${cnSeq}`;

      const cnIns = await client.query<{ issued_at: Date }>(
        `INSERT INTO credit_notes (id, batch_id, manufacturer_id, amount, status)
         VALUES ($1, $2, $3, $4::numeric, 'issued')
         RETURNING issued_at`,
        [cnId, row.id, row.manufacturer_id, row.total_value]
      );

      await client.query(`UPDATE return_batches SET status = 'reconciled' WHERE id = $1`, [row.id]);
      await client.query(`UPDATE return_requests SET status = 'credited' WHERE batch_id = $1`, [
        row.id,
      ]);

      const amount = fromPaise(toPaise(row.total_value));

      return {
        creditNote: {
          id: cnId,
          batchId: row.id,
          manufacturerId: row.manufacturer_id,
          manufacturerName: row.manufacturer_name,
          amount,
          status: 'issued',
          issuedAt: new Date(cnIns.rows[0].issued_at).toISOString(),
        },
        batch: {
          id: row.id,
          manufacturerId: row.manufacturer_id,
          manufacturerName: row.manufacturer_name,
          itemCount: Number(row.item_count),
          totalValue: amount,
          status: 'reconciled',
          shippedDate: row.shipped_date ? new Date(row.shipped_date).toISOString() : undefined,
          createdAt: new Date(row.created_at).toISOString(),
        },
      };
    });
  }

  async getBillingAndInvoices(): Promise<BillingResponse> {
    const retRes = await query<{
      id: string;
      name: string;
      contact_name: string | null;
      phone: string | null;
      city: string | null;
      payment_mode: 'prepaid-only' | 'credit-limit' | 'cash-on-delivery';
      credit_limit: string;
      outstanding_balance: string;
      tier: string;
    }>(
      `SELECT r.id, r.name, r.contact_name, r.phone, r.city, r.payment_mode,
              COALESCE(cl.credit_limit, r.credit_limit) AS credit_limit,
              COALESCE(cl.outstanding_balance, r.outstanding_balance) AS outstanding_balance,
              r.tier
       FROM retailers r
       LEFT JOIN credit_ledger cl ON cl.retailer_id = r.id
       ORDER BY r.id ASC`
    );

    const retailersCreditLedger = retRes.rows.map((r) => {
      const limitPaise = toPaise(r.credit_limit);
      const outPaise = toPaise(r.outstanding_balance);
      const isCreditExceeded = outPaise > limitPaise && limitPaise > 0;
      return {
        id: r.id,
        name: r.name,
        contactName: r.contact_name || '',
        phone: r.phone || '',
        city: r.city || '',
        paymentMode: r.payment_mode,
        creditLimit: fromPaise(limitPaise),
        outstandingBalance: fromPaise(outPaise),
        tier: r.tier,
        isCreditExceeded,
        availableCredit: fromPaise(Math.max(0, limitPaise - outPaise)),
      };
    });

    const invRes = await query<{
      id: string;
      order_id: string;
      retailer_id: string;
      retailer_name: string;
      amount: string;
      status: InvoiceRecord['status'];
      due_date: Date;
    }>(
      `SELECT i.id, i.order_id, i.retailer_id, r.name AS retailer_name, i.amount, i.status, i.due_date
       FROM invoices i
       JOIN retailers r ON r.id = i.retailer_id
       ORDER BY i.created_at DESC`
    );

    const nowMs = Date.now();
    const invoices: InvoiceRecord[] = invRes.rows.map((inv) => {
      const dueMs = new Date(inv.due_date).getTime();
      const daysPastDue = Math.floor((nowMs - dueMs) / 86400000);
      let agingBucket = '0-30 days';
      if (daysPastDue > 60) agingBucket = '60+ days';
      else if (daysPastDue > 30) agingBucket = '30-60 days';

      return {
        id: inv.id,
        orderId: inv.order_id,
        retailerId: inv.retailer_id,
        retailerName: inv.retailer_name,
        amount: fromPaise(toPaise(inv.amount)),
        agingBucket,
        status: inv.status,
        dueDate: new Date(inv.due_date).toISOString().slice(0, 10),
      };
    });

    return { retailersCreditLedger, invoices };
  }

  async payInvoice(invoiceId: string): Promise<PayInvoiceResult> {
    return withTransaction(async (client) => {
      const invRes = await client.query<{
        id: string;
        order_id: string;
        retailer_id: string;
        retailer_name: string;
        amount: string;
        status: InvoiceRecord['status'];
        due_date: Date;
      }>(
        `SELECT i.id, i.order_id, i.retailer_id, r.name AS retailer_name, i.amount, i.status, i.due_date
         FROM invoices i
         JOIN retailers r ON r.id = i.retailer_id
         WHERE i.id = $1
         FOR UPDATE OF i`,
        [invoiceId]
      );

      if (invRes.rowCount === 0) throw new NotFoundError('Invoice not found');
      const inv = invRes.rows[0];
      if (inv.status === 'paid') {
        throw new ConflictError('Invoice is already paid');
      }

      await client.query(`UPDATE invoices SET status = 'paid' WHERE id = $1`, [inv.id]);

      const paySeq = await this.nextSeq(client, 'payment_seq');
      await client.query(
        `INSERT INTO payments (id, invoice_id, retailer_id, amount, payment_method)
         VALUES ($1, $2, $3, $4::numeric, 'Bank Transfer')`,
        [`PAY-${paySeq}`, inv.id, inv.retailer_id, inv.amount]
      );

      const ordRes = await client.query<{
        id: string;
        status: Order['status'];
        payment_mode: string;
      }>(`SELECT id, status, payment_mode FROM orders WHERE id = $1 FOR UPDATE`, [inv.order_id]);

      let orderReleased = false;
      if (ordRes.rowCount && ordRes.rows[0]) {
        const ord = ordRes.rows[0];
        if (ord.status === 'held' && ord.payment_mode === 'prepaid-only') {
          await client.query(
            `UPDATE orders SET status = 'approved', hold_reason = NULL WHERE id = $1`,
            [ord.id]
          );
          await client.query(
            `UPDATE order_items SET allocated_qty = requested_qty WHERE order_id = $1`,
            [ord.id]
          );
          const itemsRes = await client.query<{ sku: string; requested_qty: number }>(
            `SELECT sku, requested_qty FROM order_items WHERE order_id = $1`,
            [ord.id]
          );
          for (const item of itemsRes.rows) {
            await this.deductStockFefo(
              client,
              item.sku,
              Number(item.requested_qty),
              ord.id,
              `Prepaid Invoice ${inv.id} Settled: Dispatch ${ord.id} (${inv.retailer_name})`
            );
          }
          orderReleased = true;
        } else if (ord.payment_mode === 'credit-limit') {
          const retRes = await client.query<{
            credit_limit: string;
            outstanding_balance: string;
          }>(
            `SELECT credit_limit, outstanding_balance FROM retailers WHERE id = $1 FOR UPDATE`,
            [inv.retailer_id]
          );
          if (retRes.rowCount && retRes.rows[0]) {
            const nextOut = Math.max(
              0,
              toPaise(retRes.rows[0].outstanding_balance) - toPaise(inv.amount)
            );
            await this.syncCreditBalance(
              client,
              inv.retailer_id,
              toPaise(retRes.rows[0].credit_limit),
              nextOut
            );
          }
        }
      }

      return {
        invoice: {
          id: inv.id,
          orderId: inv.order_id,
          retailerId: inv.retailer_id,
          retailerName: inv.retailer_name,
          amount: fromPaise(toPaise(inv.amount)),
          agingBucket: '0-30 days',
          status: 'paid',
          dueDate: new Date(inv.due_date).toISOString().slice(0, 10),
        },
        orderReleased,
      };
    });
  }

  async getProfitAndLoss(): Promise<ProfitLossResponse> {
    const totRes = await query<{ revenue: string; cost: string }>(
      `SELECT
         COALESCE(SUM(oi.subtotal), 0) AS revenue,
         COALESCE(SUM(oi.requested_qty * p.cost_price), 0) AS cost
       FROM orders o
       JOIN order_items oi ON oi.order_id = o.id
       JOIN products p ON p.sku = oi.sku
       WHERE o.status IN ('approved', 'dispatched', 'delivered')`
    );

    const badDebtRes = await query<{ bad_debt: string }>(
      `SELECT COALESCE(SUM(amount), 0) AS bad_debt FROM invoices WHERE status = 'bad_debt'`
    );

    const revPaise = toPaise(totRes.rows[0]?.revenue || '0');
    const costPaise = toPaise(totRes.rows[0]?.cost || '0');
    const marginPaise = revPaise - costPaise;
    const badDebtPaise = toPaise(badDebtRes.rows[0]?.bad_debt || '0');
    const netPaise = marginPaise - badDebtPaise;
    const marginPct =
      revPaise > 0 ? `${((marginPaise / revPaise) * 100).toFixed(2)}%` : '0.00%';

    const histRes = await query<{ month: string; revenue: string; cost: string }>(
      `SELECT
         TO_CHAR(DATE_TRUNC('month', o.created_at), 'Mon YYYY') AS month,
         COALESCE(SUM(oi.subtotal), 0) AS revenue,
         COALESCE(SUM(oi.requested_qty * p.cost_price), 0) AS cost
       FROM orders o
       JOIN order_items oi ON oi.order_id = o.id
       JOIN products p ON p.sku = oi.sku
       WHERE o.status IN ('approved', 'dispatched', 'delivered')
       GROUP BY DATE_TRUNC('month', o.created_at)
       ORDER BY DATE_TRUNC('month', o.created_at) ASC
       LIMIT 6`
    );

    return {
      snapshot: {
        revenue: fromPaise(revPaise),
        costOfGoods: fromPaise(costPaise),
        grossMargin: fromPaise(marginPaise),
        grossMarginPercent: marginPct,
        flaggedBadDebt: fromPaise(badDebtPaise),
        netProfit: fromPaise(netPaise),
      },
      monthlyHistory: histRes.rows.map((h) => {
        const r = toPaise(h.revenue);
        const c = toPaise(h.cost);
        return {
          month: h.month,
          revenue: fromPaise(r),
          cost: fromPaise(c),
          margin: fromPaise(r - c),
        };
      }),
    };
  }

  async getManufacturerPOs(): Promise<ManufacturerPORecord[]> {
    const res = await query<{
      id: string;
      manufacturer_id: string;
      manufacturer_name: string;
      sku: string;
      product_name: string;
      ordered_qty: number;
      status: string;
      estimated_arrival: Date | null;
      auto_generated: boolean;
    }>(
      `SELECT po.id, po.manufacturer_id, m.name AS manufacturer_name, po.sku,
              p.name AS product_name, po.ordered_qty, po.status, po.estimated_arrival, po.auto_generated
       FROM purchase_orders po
       JOIN manufacturers m ON m.id = po.manufacturer_id
       JOIN products p ON p.sku = po.sku
       ORDER BY po.created_at DESC`
    );

    return res.rows.map((r) => ({
      id: r.id,
      manufacturerId: r.manufacturer_id,
      manufacturerName: r.manufacturer_name,
      sku: r.sku,
      productName: r.product_name,
      orderedQty: Number(r.ordered_qty),
      status: r.status,
      estimatedArrival: r.estimated_arrival
        ? new Date(r.estimated_arrival).toISOString().slice(0, 10)
        : '',
      autoGenerated: Boolean(r.auto_generated),
    }));
  }

  async updateManufacturerPOStatus(
    poId: string,
    status: string
  ): Promise<ManufacturerPORecord | null> {
    const allowed = ['drafted', 'sent', 'dispatched', 'in_transit', 'arrived', 'verified'];
    if (!allowed.includes(status)) {
      throw new ValidationError(`Invalid purchase order status: ${status}`);
    }

    const res = await query<{
      id: string;
      manufacturer_id: string;
      sku: string;
      ordered_qty: number;
      status: string;
      estimated_arrival: Date | null;
      auto_generated: boolean;
    }>(
      `UPDATE purchase_orders
       SET status = $1
       WHERE id = $2
       RETURNING id, manufacturer_id, sku, ordered_qty, status, estimated_arrival, auto_generated`,
      [status, poId]
    );

    if (res.rowCount === 0) return null;
    const row = res.rows[0];

    const metaRes = await query<{ manufacturer_name: string; product_name: string }>(
      `SELECT m.name AS manufacturer_name, p.name AS product_name
       FROM manufacturers m, products p
       WHERE m.id = $1 AND p.sku = $2`,
      [row.manufacturer_id, row.sku]
    );

    return {
      id: row.id,
      manufacturerId: row.manufacturer_id,
      manufacturerName: metaRes.rows[0]?.manufacturer_name || '',
      sku: row.sku,
      productName: metaRes.rows[0]?.product_name || '',
      orderedQty: Number(row.ordered_qty),
      status: row.status,
      estimatedArrival: row.estimated_arrival
        ? new Date(row.estimated_arrival).toISOString().slice(0, 10)
        : '',
      autoGenerated: Boolean(row.auto_generated),
    };
  }

  private async loadDiscountRules(client?: PoolClient): Promise<DiscountRule[]> {
    const sql = `SELECT min_age_days, max_age_days, discount_percent, description
                 FROM discount_rules ORDER BY min_age_days ASC`;
    const res = client
      ? await client.query<{ min_age_days: number; max_age_days: number; discount_percent: string; description: string | null }>(sql)
      : await query<{ min_age_days: number; max_age_days: number; discount_percent: string; description: string | null }>(sql);
    if (res.rowCount === 0) return DEFAULT_DISCOUNT_RULES;
    return res.rows.map((r) => ({
      minAgeDays: Number(r.min_age_days),
      maxAgeDays: Number(r.max_age_days),
      discountPercent: Number(r.discount_percent),
      description: r.description || `${Number(r.discount_percent)}% clearance`,
    }));
  }

  async getDiscountRules(): Promise<DiscountRule[]> {
    return this.loadDiscountRules();
  }

  async getStockBatches(): Promise<StockBatchRecord[]> {
    const res = await query<{
      id: string;
      sku: string;
      quantity: number;
      received_date: Date;
      expiry_date: Date | null;
    }>(
      `SELECT id, sku, quantity, received_date, expiry_date
       FROM stock_batches
       WHERE quantity > 0
       ORDER BY sku ASC, expiry_date ASC NULLS LAST, received_date ASC`
    );
    return res.rows.map((b) => ({
      id: b.id,
      sku: b.sku,
      quantity: Number(b.quantity),
      receivedDate: new Date(b.received_date).toISOString().slice(0, 10),
      expiryDate: b.expiry_date ? new Date(b.expiry_date).toISOString().slice(0, 10) : null,
    }));
  }

  async getDemandEvents(): Promise<DemandEventRecord[]> {
    const res = await query<{ sku: string; created_at: Date; requested_qty: number }>(
      `SELECT oi.sku, o.created_at, oi.requested_qty
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.created_at >= NOW() - INTERVAL '26 weeks'
       ORDER BY o.created_at ASC`
    );
    return res.rows.map((r) => ({
      sku: r.sku,
      date: new Date(r.created_at).toISOString(),
      quantity: Number(r.requested_qty),
    }));
  }

  async getManufacturers(): Promise<ManufacturerRecord[]> {
    const res = await query<{ id: string; name: string; lead_time_days: number | null }>(
      `SELECT id, name, lead_time_days FROM manufacturers ORDER BY id ASC`
    );
    return res.rows.map((m) => ({ id: m.id, name: m.name, leadTimeDays: Number(m.lead_time_days ?? 7) }));
  }

  async createPurchaseOrder(input: CreatePurchaseOrderInput): Promise<ManufacturerPORecord> {
    if (!Number.isInteger(input.orderedQty) || input.orderedQty <= 0) {
      throw new ValidationError('orderedQty must be a positive integer');
    }
    return withTransaction(async (client) => {
      const metaRes = await client.query<{ manufacturer_name: string; product_name: string; lead_time_days: number | null }>(
        `SELECT m.name AS manufacturer_name, p.name AS product_name, m.lead_time_days
         FROM products p JOIN manufacturers m ON m.id = p.manufacturer_id
         WHERE p.sku = $1 AND m.id = $2`,
        [input.sku, input.manufacturerId]
      );
      if (metaRes.rowCount === 0) {
        throw new NotFoundError(`SKU ${input.sku} is not supplied by manufacturer ${input.manufacturerId}`);
      }
      const meta = metaRes.rows[0];
      const seq = await this.nextSeq(client, 'po_seq');
      const id = `PO-MFG-${seq}`;
      const status = input.status || 'drafted';
      const leadDays = Number(meta.lead_time_days ?? 7);
      const ins = await client.query<{ estimated_arrival: Date }>(
        `INSERT INTO purchase_orders (id, manufacturer_id, sku, ordered_qty, status, auto_generated, estimated_arrival)
         VALUES ($1, $2, $3, $4, $5, $6, CURRENT_DATE + ($7::int) * INTERVAL '1 day')
         RETURNING estimated_arrival`,
        [id, input.manufacturerId, input.sku, input.orderedQty, status, input.autoGenerated, leadDays]
      );
      return {
        id,
        manufacturerId: input.manufacturerId,
        manufacturerName: meta.manufacturer_name,
        sku: input.sku,
        productName: meta.product_name,
        orderedQty: input.orderedQty,
        status,
        estimatedArrival: new Date(ins.rows[0].estimated_arrival).toISOString().slice(0, 10),
        autoGenerated: input.autoGenerated,
      };
    });
  }

  async updateOrderFulfilment(orderId: string, status: FulfilmentStatus): Promise<Order> {
    const requiredFrom = status === 'dispatched' ? ['approved', 'placed'] : ['dispatched'];
    const res = await query<{ id: string }>(
      `UPDATE orders SET status = $1 WHERE id = $2 AND status = ANY($3::varchar[]) RETURNING id`,
      [status, orderId, requiredFrom]
    );
    if (res.rowCount === 0) {
      const exists = await query<{ status: string }>(`SELECT status FROM orders WHERE id = $1`, [orderId]);
      if (exists.rowCount === 0) throw new NotFoundError('Order not found');
      throw new ConflictError(
        `Order ${orderId} is '${exists.rows[0].status}'; it must be ${requiredFrom.join(' or ')} to mark it ${status}`
      );
    }
    const orders = await this.getOrders({});
    const updated = orders.find((o) => o.id === orderId);
    if (!updated) throw new NotFoundError('Order not found');
    return updated;
  }
  /* ---------------------------- Books hooks ----------------------------- */

  async getAccountingSource(): Promise<AccountingSourceData> {
    const [ret, prod, mfg, ord, items, inv, gr] = await Promise.all([
      query<{ id: string; name: string; city: string | null; phone: string | null; payment_mode: string; credit_limit: string }>(
        `SELECT r.id, r.name, r.city, r.phone, r.payment_mode, COALESCE(cl.credit_limit, r.credit_limit) AS credit_limit
         FROM retailers r LEFT JOIN credit_ledger cl ON cl.retailer_id = r.id ORDER BY r.id`
      ),
      query<{
        sku: string;
        name: string;
        category: string;
        manufacturer_id: string | null;
        unit_price: string;
        cost_price: string;
        unit_of_measure: string | null;
        current_stock: string;
      }>(
        `SELECT p.sku, p.name, p.category, p.manufacturer_id, p.unit_price, p.cost_price, p.unit_of_measure,
                COALESCE(SUM(sb.quantity), 0) AS current_stock
         FROM products p LEFT JOIN stock_batches sb ON sb.sku = p.sku
         GROUP BY p.sku ORDER BY p.sku`
      ),
      query<{ id: string; name: string }>(`SELECT id, name FROM manufacturers ORDER BY id`),
      query<{ id: string; retailer_id: string; created_at: Date; status: string; total_amount: string }>(
        `SELECT id, retailer_id, created_at, status, total_amount FROM orders`
      ),
      query<{ order_id: string; sku: string; requested_qty: number; unit_price: string }>(
        `SELECT order_id, sku, requested_qty, unit_price FROM order_items ORDER BY id`
      ),
      query<{ id: string; order_id: string; retailer_id: string; amount: string; status: string; created_at: Date; due_date: Date }>(
        `SELECT id, order_id, retailer_id, amount, status, created_at, due_date FROM invoices`
      ),
      query<{
        id: string;
        po_id: string;
        sku: string;
        manufacturer_id: string | null;
        received_qty: number;
        status: string;
        received_date: Date;
      }>(
        `SELECT gr.id, gr.po_id, gr.sku, po.manufacturer_id, gr.received_qty, gr.status, gr.received_date
         FROM goods_receipts gr LEFT JOIN purchase_orders po ON po.id = gr.po_id`
      ),
    ]);
    const itemsByOrder = new Map<string, { sku: string; qty: number; unitPrice: number }[]>();
    for (const it of items.rows) {
      const list = itemsByOrder.get(it.order_id) || [];
      list.push({ sku: it.sku, qty: Number(it.requested_qty), unitPrice: fromPaise(toPaise(it.unit_price)) });
      itemsByOrder.set(it.order_id, list);
    }
    const isoDate = (d: Date) => {
      const x = new Date(d);
      return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    };
    return {
      retailers: ret.rows.map((r) => ({
        id: r.id,
        name: r.name,
        city: r.city || '',
        phone: r.phone || '',
        paymentMode: r.payment_mode,
        creditLimit: fromPaise(toPaise(r.credit_limit)),
      })),
      products: prod.rows.map((p) => ({
        sku: p.sku,
        name: p.name,
        category: p.category,
        manufacturerId: p.manufacturer_id,
        unitPrice: fromPaise(toPaise(p.unit_price)),
        costPrice: fromPaise(toPaise(p.cost_price)),
        unitOfMeasure: p.unit_of_measure || 'Units',
        currentStock: Number(p.current_stock),
      })),
      manufacturers: mfg.rows,
      orders: ord.rows.map((o) => ({
        id: o.id,
        retailerId: o.retailer_id,
        createdAt: new Date(o.created_at).toISOString(),
        status: o.status,
        totalAmount: fromPaise(toPaise(o.total_amount)),
        items: itemsByOrder.get(o.id) || [],
      })),
      invoices: inv.rows.map((i) => ({
        id: i.id,
        orderId: i.order_id,
        retailerId: i.retailer_id,
        amount: fromPaise(toPaise(i.amount)),
        status: i.status,
        createdAt: new Date(i.created_at).toISOString(),
        dueDate: isoDate(i.due_date),
      })),
      goodsReceipts: gr.rows.map((g) => ({
        id: g.id,
        poId: g.po_id,
        sku: g.sku,
        manufacturerId: g.manufacturer_id,
        receivedQty: Number(g.received_qty),
        status: g.status,
        receivedDate: new Date(g.received_date).toISOString(),
      })),
    };
  }

  async adjustStock(input: { sku: string; delta: number; label: string; referenceId: string }): Promise<number> {
    if (!Number.isInteger(input.delta) || input.delta === 0) throw new ValidationError('delta must be a non-zero integer');
    return withTransaction(async (client) => {
      const prodRes = await client.query(`SELECT sku FROM products WHERE sku = $1 FOR UPDATE`, [input.sku]);
      if (prodRes.rowCount === 0) throw new NotFoundError(`Product SKU not found: ${input.sku}`);
      const batchRes = await client.query<{ id: string; quantity: number }>(
        `SELECT id, quantity FROM stock_batches WHERE sku = $1 AND quantity > 0
         ORDER BY expiry_date ASC NULLS LAST, received_date ASC, id ASC FOR UPDATE`,
        [input.sku]
      );
      const available = batchRes.rows.reduce((sum, b) => sum + Number(b.quantity), 0);
      if (input.delta < 0) {
        const qty = -input.delta;
        if (available < qty) throw new InsufficientStockError(input.sku, qty, available);
        let remaining = qty;
        for (const batch of batchRes.rows) {
          if (remaining <= 0) break;
          const take = Math.min(remaining, Number(batch.quantity));
          await client.query(`UPDATE stock_batches SET quantity = quantity - $1 WHERE id = $2`, [take, batch.id]);
          remaining -= take;
        }
      } else {
        const batchSeq = await this.nextSeq(client, 'stock_batch_seq');
        await client.query(
          `INSERT INTO stock_batches (id, sku, quantity, received_date, expiry_date, source_goods_receipt_id)
           VALUES ($1, $2, $3, CURRENT_DATE, NULL, NULL)`,
          [`batch_${batchSeq}`, input.sku, input.delta]
        );
      }
      const balance = available + input.delta;
      const movSeq = await this.nextSeq(client, 'stock_movement_seq');
      await client.query(
        `INSERT INTO stock_movements (id, sku, type, delta, balance_after, reference_type, reference_id, reference_label)
         VALUES ($1, $2, $3, $4, $5, 'adjustment', $6, $7)`,
        [`sm_${movSeq}`, input.sku, input.delta < 0 ? 'OUT' : 'IN', input.delta, balance, input.referenceId, input.label]
      );
      return balance;
    });
  }

  async upsertProducts(products: ProductUpsertInput[]): Promise<void> {
    await withTransaction(async (client) => {
      for (const p of products) {
        await client.query(
          `INSERT INTO products (sku, name, category, manufacturer_id, unit_price, cost_price, unit_of_measure)
           VALUES ($1, $2, $3, $4, $5::numeric, $6::numeric, $7)
           ON CONFLICT (sku) DO UPDATE SET
             name = EXCLUDED.name,
             category = EXCLUDED.category,
             manufacturer_id = COALESCE(EXCLUDED.manufacturer_id, products.manufacturer_id),
             unit_price = EXCLUDED.unit_price,
             cost_price = EXCLUDED.cost_price,
             unit_of_measure = EXCLUDED.unit_of_measure`,
          [p.sku, p.name, p.category, p.manufacturerId, toPgNumeric(toPaise(p.unitPrice)), toPgNumeric(toPaise(p.costPrice)), p.unitOfMeasure]
        );
      }
    });
  }

  async upsertRetailers(retailers: RetailerUpsertInput[]): Promise<void> {
    await withTransaction(async (client) => {
      for (const r of retailers) {
        const limit = toPgNumeric(toPaise(r.creditLimit));
        await client.query(
          `INSERT INTO retailers (id, name, city, phone, payment_mode, credit_limit, outstanding_balance, tier)
           VALUES ($1, $2, $3, $4, $5, $6::numeric, 0, 'silver')
           ON CONFLICT (id) DO UPDATE SET
             name = EXCLUDED.name, city = EXCLUDED.city, phone = EXCLUDED.phone,
             payment_mode = EXCLUDED.payment_mode, credit_limit = EXCLUDED.credit_limit`,
          [r.id, r.name, r.city, r.phone, r.paymentMode, limit]
        );
        await client.query(
          `INSERT INTO credit_ledger (retailer_id, credit_limit, outstanding_balance)
           VALUES ($1, $2::numeric, 0)
           ON CONFLICT (retailer_id) DO UPDATE SET credit_limit = EXCLUDED.credit_limit, last_updated = CURRENT_TIMESTAMP`,
          [r.id, limit]
        );
      }
    });
  }
}
