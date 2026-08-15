/**
 * Unit tests for admin reporting endpoints.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';
import type { Mock } from 'vitest';

// ── Mock DB ───────────────────────────────────────────────────────────────────
const mockDb = vi.hoisted(() => ({
  select: vi.fn(),
  from: vi.fn(),
  where: vi.fn(),
  limit: vi.fn(),
  orderBy: vi.fn(),
  groupBy: vi.fn(),
  innerJoin: vi.fn(),
}));

vi.mock('../../../db/client.js', () => ({ db: mockDb }));
vi.mock('../../../db/schema.js', () => ({
  orders: { status: 'status', createdAt: 'createdAt', totalAmount: 'totalAmount' },
  orderItems: { orderId: 'orderId', sku: 'sku', titleSnapshot: 'titleSnapshot' },
  cachedInventory: { cachedQuantity: 'cachedQuantity' },
}));
vi.mock('drizzle-orm', () => ({
  eq: vi.fn(),
  and: vi.fn((...a: unknown[]) => ({ _and: a })),
  gte: vi.fn(),
  lte: vi.fn(),
  inArray: vi.fn(),
  desc: vi.fn(),
  sql: Object.assign(
    (_strings: TemplateStringsArray, ..._vals: unknown[]) => ({ _sql: 'mock-sql' }),
    { raw: (_s: string) => ({ _sql: _s }) }
  ),
}));

function makeReq(query: Record<string, string> = {}): Request {
  return { query, ip: '127.0.0.1' } as unknown as Request;
}

function makeRes(): { res: Response; status: Mock; json: Mock } {
  const json = vi.fn();
  const status = vi.fn().mockImplementation(() => ({ json }));
  return { res: { status, json } as unknown as Response, status, json };
}

function makeChain(result: unknown[]) {
  const chain = {
    from: vi.fn(),
    where: vi.fn(),
    limit: vi.fn().mockResolvedValue(result),
    orderBy: vi.fn().mockResolvedValue(result),
    groupBy: vi.fn(),
    innerJoin: vi.fn(),
  };
  chain.from.mockReturnValue(chain);
  chain.where.mockReturnValue(chain);
  chain.groupBy.mockReturnValue(chain);
  chain.innerJoin.mockReturnValue(chain);
  return chain;
}

// ── Overview tests ────────────────────────────────────────────────────────────
describe('GET /api/admin/reports/overview', () => {
  let handler: (req: Request, res: Response) => Promise<void>;

  beforeEach(async () => {
    vi.clearAllMocks();
    const mod = await import('../../api/admin/reports/overview/GET.js');
    handler = mod.default;
  });

  it('returns overview shape with numeric fields', async () => {
    // 5 parallel selects — all return the same mock data
    mockDb.select.mockReturnValue(makeChain([{ total: '12500.00', count: 42 }]));

    const { res, json } = makeRes();
    await handler(makeReq(), res);

    const result = (json as Mock).mock.calls[0][0] as Record<string, unknown>;
    expect(typeof result['totalRevenue']).toBe('number');
    expect(typeof result['totalOrders']).toBe('number');
    expect(typeof result['pendingOrders']).toBe('number');
    expect(typeof result['fulfillmentReviewOrders']).toBe('number');
    expect(typeof result['lowStockItems']).toBe('number');
  });

  it('returns 500 on DB error', async () => {
    const errChain = makeChain([]);
    errChain.limit.mockRejectedValue(new Error('DB down'));
    mockDb.select.mockReturnValue(errChain);

    const { res, status } = makeRes();
    await handler(makeReq(), res);

    expect(status).toHaveBeenCalledWith(500);
  });
});

// ── Sales report tests ────────────────────────────────────────────────────────
describe('GET /api/admin/reports/sales', () => {
  let handler: (req: Request, res: Response) => Promise<void>;

  beforeEach(async () => {
    vi.clearAllMocks();
    const mod = await import('../../api/admin/reports/sales/GET.js');
    handler = mod.default;
  });

  it('returns correct shape for daily granularity', async () => {
    const timeSeriesChain = makeChain([
      { period: '2026-08-15', orderCount: 5, revenue: '625.00' },
    ]);
    const topSkusChain = makeChain([
      { sku: 'COKE-355ML', titleSnapshot: 'Coca-Cola 355ml', totalQuantity: 20, totalRevenue: '100.00' },
    ]);
    mockDb.select
      .mockReturnValueOnce(timeSeriesChain)
      .mockReturnValueOnce(topSkusChain);

    const { res, json } = makeRes();
    await handler(makeReq({ granularity: 'daily' }), res);

    const result = (json as Mock).mock.calls[0][0] as {
      granularity: string;
      timeSeries: unknown[];
      topSkus: unknown[];
    };
    expect(result.granularity).toBe('daily');
    expect(Array.isArray(result.timeSeries)).toBe(true);
    expect(Array.isArray(result.topSkus)).toBe(true);
  });

  it('returns 400 for invalid granularity', async () => {
    const { res, status } = makeRes();
    await handler(makeReq({ granularity: 'hourly' }), res);
    expect(status).toHaveBeenCalledWith(400);
  });

  it('accepts monthly granularity', async () => {
    mockDb.select.mockReturnValue(makeChain([]));

    const { res, json } = makeRes();
    await handler(makeReq({ granularity: 'monthly' }), res);

    const result = (json as Mock).mock.calls[0][0] as { granularity: string };
    expect(result.granularity).toBe('monthly');
  });
});
