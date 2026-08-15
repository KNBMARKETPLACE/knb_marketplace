/**
 * Integration tests for POST /api/admin/orders/:id/refund
 *
 * Tests:
 *   - Full refund sets status to REFUNDED
 *   - Partial refund sets status to PARTIALLY_REFUNDED
 *   - Non-refundable status returns 422
 *   - Amount exceeding order total returns 422
 *   - No payment transaction returns 422
 *   - Non-existent order returns 404
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';
import type { Mock } from 'vitest';

// ── Mock DB ───────────────────────────────────────────────────────────────────
const { mockTx, mockDb } = vi.hoisted(() => {
  const mockTx = {
    insert: vi.fn().mockReturnThis(),
    values: vi.fn().mockResolvedValue([{ insertId: 1 }]),
    update: vi.fn().mockReturnThis(),
    set: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) }),
  };

  const mockDb = {
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue([]),
    orderBy: vi.fn().mockResolvedValue([]),
    insert: vi.fn().mockReturnThis(),
    values: vi.fn().mockResolvedValue(undefined),
    update: vi.fn().mockReturnThis(),
    set: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) }),
    transaction: vi.fn().mockImplementation(async (fn: (tx: typeof mockTx) => Promise<void>) => {
      await fn(mockTx);
    }),
  };

  return { mockTx, mockDb };
});

vi.mock('../../../db/client.js', () => ({ db: mockDb }));
vi.mock('../../../db/schema.js', () => ({
  orders: {},
  orderStatusHistory: {},
  refunds: {},
  paymentTransactions: {},
  auditLogs: {},
}));
vi.mock('drizzle-orm', () => ({
  eq: vi.fn((_c: unknown, v: unknown) => ({ _eq: v })),
  and: vi.fn((...a: unknown[]) => ({ _and: a })),
  desc: vi.fn((c: unknown) => ({ _desc: c })),
  gte: vi.fn(),
  lte: vi.fn(),
  inArray: vi.fn(),
  sql: vi.fn(),
}));

// ── Helpers ───────────────────────────────────────────────────────────────────
const ORDER_ID = '550e8400-e29b-41d4-a716-446655440001';
const TX_ID = '550e8400-e29b-41d4-a716-446655440002';

const DELIVERED_ORDER = { id: ORDER_ID, status: 'DELIVERED', totalAmount: '125.50' };
const AWAITING_ORDER = { id: ORDER_ID, status: 'AWAITING_PAYMENT', totalAmount: '125.50' };
const PAYMENT_TX = { id: TX_ID };

function makeReq(body: Record<string, unknown> = {}): Request {
  return {
    params: { id: ORDER_ID },
    body: { amount: 125.50, reason: 'Customer requested refund', ...body },
    ip: '127.0.0.1',
    socket: { remoteAddress: '127.0.0.1' },
    user: { id: '550e8400-e29b-41d4-a716-446655440099', role: 'OWNER' },
  } as unknown as Request;
}

function makeRes(): { res: Response; status: Mock; json: Mock } {
  const json = vi.fn();
  const status = vi.fn().mockImplementation(() => ({ json }));
  return { res: { status, json } as unknown as Response, status, json };
}

function makeSelectChain(results: unknown[][]): ReturnType<typeof vi.fn> {
  let callCount = 0;
  return vi.fn().mockImplementation(() => {
    const idx = callCount++;
    const result = results[idx] ?? [];
    const chain = {
      from: vi.fn(),
      where: vi.fn(),
      limit: vi.fn().mockResolvedValue(result),
      orderBy: vi.fn().mockResolvedValue(result),
    };
    chain.from.mockReturnValue(chain);
    chain.where.mockReturnValue(chain);
    return chain;
  });
}

function setupSelect(results: unknown[][]): void {
  const impl = makeSelectChain(results);
  mockDb.select.mockImplementation(impl as Parameters<typeof mockDb.select.mockImplementation>[0]);
}

describe('POST /api/admin/orders/:id/refund', () => {
  let handler: (req: Request, res: Response) => Promise<void>;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockDb.insert.mockReturnThis();
    mockDb.values.mockResolvedValue(undefined);
    mockDb.update.mockReturnThis();
    mockDb.set.mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
    mockDb.transaction.mockImplementation(async (fn: (tx: typeof mockTx) => Promise<void>) => {
      await fn(mockTx);
    });
    mockTx.insert.mockReturnThis();
    mockTx.values.mockResolvedValue([{ insertId: 1 }]);
    mockTx.update.mockReturnThis();
    mockTx.set.mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });

    const mod = await import('../../api/admin/orders/id/refund/POST.js');
    handler = mod.default;
  });

  it('full refund sets status to REFUNDED and returns ok:true', async () => {
    setupSelect([[DELIVERED_ORDER], [PAYMENT_TX]]);
    const { res, json } = makeRes();
    await handler(makeReq({ amount: 125.50 }), res);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ ok: true, newStatus: 'REFUNDED', isFullRefund: true })
    );
  });

  it('partial refund sets status to PARTIALLY_REFUNDED', async () => {
    setupSelect([[DELIVERED_ORDER], [PAYMENT_TX]]);
    const { res, json } = makeRes();
    await handler(makeReq({ amount: 50.00 }), res);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ ok: true, newStatus: 'PARTIALLY_REFUNDED', isFullRefund: false })
    );
  });

  it('returns 422 when order is in non-refundable state (AWAITING_PAYMENT)', async () => {
    setupSelect([[AWAITING_ORDER]]);
    const { res, status } = makeRes();
    await handler(makeReq(), res);
    expect(status).toHaveBeenCalledWith(422);
  });

  it('returns 422 when refund amount exceeds order total', async () => {
    setupSelect([[DELIVERED_ORDER]]);
    const { res, status, json } = makeRes();
    await handler(makeReq({ amount: 999.99 }), res);
    expect(status).toHaveBeenCalledWith(422);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ error: expect.stringContaining('exceeds') })
    );
  });

  it('returns 422 when no payment transaction exists', async () => {
    setupSelect([[DELIVERED_ORDER], []]);
    const { res, status } = makeRes();
    await handler(makeReq(), res);
    expect(status).toHaveBeenCalledWith(422);
  });

  it('returns 404 for non-existent order', async () => {
    setupSelect([[]]);
    const { res, status } = makeRes();
    await handler(makeReq(), res);
    expect(status).toHaveBeenCalledWith(404);
  });

  it('returns 400 for negative refund amount', async () => {
    const { res, status } = makeRes();
    await handler(makeReq({ amount: -10 }), res);
    expect(status).toHaveBeenCalledWith(400);
  });

  it('returns 400 for missing reason', async () => {
    const { res, status } = makeRes();
    await handler(makeReq({ reason: '' }), res);
    expect(status).toHaveBeenCalledWith(400);
  });
});
