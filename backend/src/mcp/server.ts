import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Request, Response } from 'express';
import { z } from 'zod';
import type { Account } from '../engines/workspace.engine';
import { storeFor, WsStore } from '../repositories/workspace.store';
import { assertOwner, lowStockProducts, pendingDues, staffWorkload } from './tools';

const asResult = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value) }] });

/**
 * Builds an MCP server bound to ONE verified account. The tenant comes from `acc.tenantId` closed
 * over here; none of the tool input schemas has a tenant/workspace field, so the model cannot
 * choose or override it. Tools are read-only.
 */
export function buildMcpServer(acc: Account, store: WsStore = storeFor(acc.tenantId)): McpServer {
  assertOwner(acc);
  const server = new McpServer({ name: 'channelpro-live-data', version: '1.0.0' });
  const load = () => store.load(acc.tenantId);
  const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

  server.registerTool(
    'get_low_stock_products',
    { description: 'Active products whose total stock is at or below their reorder level, most urgent first.', inputSchema: { limit: z.number().int().min(1).max(50).optional() }, annotations },
    async ({ limit }) => asResult(lowStockProducts(await load(), limit)),
  );
  server.registerTool(
    'get_pending_dues',
    {
      description: 'Shops with unpaid invoices: outstanding amount (paise and formatted INR), open invoice count and worst days overdue. Largest first.',
      inputSchema: { min_days_overdue: z.number().int().min(0).optional(), limit: z.number().int().min(1).max(50).optional() },
      annotations,
    },
    async ({ min_days_overdue, limit }) => asResult(pendingDues(await load(), new Date().toISOString(), { minDaysOverdue: min_days_overdue, limit })),
  );
  server.registerTool(
    'get_staff_workload',
    { description: 'Per active staff member: open and overdue tasks, tasks completed in the last 7 days, orders out for delivery and whether they checked in today.', inputSchema: {}, annotations },
    async () => asResult(staffWorkload(await load(), new Date().toISOString())),
  );
  return server;
}

/** Express handler for POST /mcp. Mount behind `requireWorkspace` so `req.wsAccount` is verified. */
export async function mcpHttpHandler(req: Request, res: Response): Promise<void> {
  let server: McpServer;
  try {
    server = buildMcpServer(req.wsAccount as Account);
  } catch (err) {
    res.status(403).json({ error: err instanceof Error ? err.message : 'Forbidden' });
    return;
  }
  // Stateless: a fresh server + transport per request, nothing shared between callers.
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on('close', () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}
