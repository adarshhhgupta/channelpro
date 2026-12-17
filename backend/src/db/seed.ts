import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { closePool, hasDatabaseUrl, withTransaction } from '../lib/pg';

function loadEnv(): void {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(__dirname, '../../.env'),
    path.resolve(__dirname, '../../../.env'),
  ];
  for (const envPath of candidates) {
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath });
    }
  }
}

function resolveSeedPath(): string {
  const candidates = [
    path.resolve(__dirname, '../../../database/seed.sql'),
    path.resolve(process.cwd(), 'database/seed.sql'),
    path.resolve(process.cwd(), '../database/seed.sql'),
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) return file;
  }
  throw new Error('Could not locate database/seed.sql');
}

export async function runSeed(options: { reset?: boolean } = {}): Promise<void> {
  loadEnv();
  if (!hasDatabaseUrl()) {
    throw new Error('DATABASE_URL is required to run seed');
  }

  const seedPath = resolveSeedPath();
  const sql = fs.readFileSync(seedPath, 'utf8');

  await withTransaction(async (client) => {
    if (options.reset) {
      console.log('[seed] --reset enabled: truncating existing data...');
      await client.query(`
        TRUNCATE TABLE
          books_audit_log,
          bill_allocations,
          voucher_entries,
          vouchers,
          order_cost_centres,
          cost_centres,
          godown_stock,
          godowns,
          item_profiles,
          party_profiles,
          books_settings,
          payments,
          invoices,
          exceptions,
          order_items,
          orders,
          goods_receipts,
          purchase_orders,
          stock_movements,
          stock_batches,
          credit_notes,
          return_batches,
          return_requests,
          complaints,
          coupons,
          discount_rules,
          document_chunks,
          credit_ledger,
          products,
          retailers,
          manufacturers,
          users
        RESTART IDENTITY CASCADE;
      `);
    }

    console.log('[seed] Applying database/seed.sql...');
    await client.query(sql);
  });
}

if (require.main === module) {
  const reset = process.argv.includes('--reset');
  runSeed({ reset })
    .then(() => {
      console.log('[seed] Done.');
      return closePool();
    })
    .catch(async (err) => {
      console.error('[seed] Failed:', err);
      await closePool().catch(() => {});
      process.exit(1);
    });
}
