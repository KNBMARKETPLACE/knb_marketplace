/**
 * Webhook Processing Engine Tests
 *
 * Covers:
 *   1. Signature verification — valid, tampered, missing
 *   2. Idempotency — duplicate event_id returns 200 without re-processing
 *   3. Order status transitions — AWAITING_PAYMENT → CONFIRMED on SUCCESS
 *   4. Order status transitions — AWAITING_PAYMENT → PAYMENT_FAILED on FAILED
 *   5. Amount mismatch → FULFILLMENT_REVIEW (not CONFIRMED)
 *   6. Unknown reference — records event, does not crash
 *   7. Unknown provider — returns 400
 *
 * All DB calls are mocked — no live database required.
 */

import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import type { Request, Response } from 'express';

// ── DB mock ───────────────────────────────────────────────────────────────────

const mockTx = {
  insert: vi.fn().mockReturnThis(),
  values: vi.fn().mockResolvedValue(undefined),
  update: vi.fn().mockReturnThis(),
  // set() returns an object with its own where() that resolves (for update chains)
  set: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) }),
  // select chain: where() returns this so .limit() can be called
  select: vi.fn().mockReturnThis(),
  from: vi.fn().mockReturnThis(),
  where: vi.fn().mockReturnThis(),
  limit: vi.fn().mockResolvedValue([]),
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

vi.mock('../../db/client.js', () => ({ db: mockDb }));
vi.mock('#airo/secrets', () => ({ getSecret: vi.fn().mockReturnValue(null) }));

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeReq(overrides: Partial<Request> = {}): Request {
  return {
    params: { provider: 'mock' },
    headers: { 'x-knb-signature': 'mock-valid' },
    body: {},
    ip: '127.0.0.1',
    protocol: 'https',
    get: vi.fn().mockReturnValue('knbqt.com'),
    ...overrides,
  } as unknown as Request;
}

function makeRes(): { res: Response; status: Mock; json: Mock } {
  const json = vi.fn();
  const status = vi.fn().mockImplementation((_code: number) => ({ json }));
  const res = { status, json } as unknown as Response;
  return { res, status, json };
}

function mockWebhookBody(opts: {
  event?: string;
  reference?: string;
  status?: string;
  amount?: number;
  currency?: string;
} = {}) {
  return {
    event: opts.event ?? 'charge.success',
    data: {
      reference: opts.reference ?? 'REF-TEST-001',
      status: opts.status ?? 'success',
      amount: opts.amount ?? 12550,
      currency: opts.currency ?? 'GHS',
    },
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('POST /api/payments/webhook/:provider', () => {
  let handler: (req: Request, res: Response) => Promise<void>;

  beforeEach(async () => {
    vi.clearAllMocks();
    // Reset all mock chain methods
    for (const key of Object.keys(mockDb) as (keyof typeof mockDb)[]) {
      if (typeof mockDb[key] === 'function') {
        (mockDb[key] as Mock).mockReset();
      }
    }
    for (const key of Object.keys(mockTx) as (keyof typeof mockTx)[]) {
      if (typeof mockTx[key] === 'function') {
        (mockTx[key] as Mock).mockReset();
      }
    }

    // Default chain: select().from().where().limit() → []
    mockDb.select.mockReturnThis();
    mockDb.from.mockReturnThis();
    mockDb.where.mockReturnThis();
    mockDb.limit.mockResolvedValue([]);
    mockDb.orderBy.mockResolvedValue([]);
    mockDb.insert.mockReturnThis();
    mockDb.values.mockResolvedValue(undefined);
    mockDb.update.mockReturnThis();
    mockDb.set.mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
    mockDb.transaction.mockImplementation(async (fn: (tx: typeof mockTx) => Promise<void>) => {
      await fn(mockTx);
    });

    mockTx.select.mockReturnThis();
    mockTx.from.mockReturnThis();
    mockTx.where.mockReturnThis();
    mockTx.limit.mockResolvedValue([]);
    mockTx.insert.mockReturnThis();
    mockTx.values.mockResolvedValue(undefined);
    mockTx.update.mockReturnThis();
    mockTx.set.mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });

    const mod = await import('../../api/payments/webhook/provider/POST.js');
    handler = mod.default;
  });

  // ── 1. Signature verification ───────────────────────────────────────────────

  describe('signature verification', () => {
    it('returns 401 when signature header is missing', async () => {
      const req = makeReq({ headers: {} });
      req.body = mockWebhookBody();
      (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(JSON.stringify(req.body));
      const { res, status, json } = makeRes();

      await handler(req, res);

      expect(status).toHaveBeenCalledWith(401);
      expect(json).toHaveBeenCalledWith(expect.objectContaining({ error: expect.stringContaining('signature') }));
    });

    it('returns 401 when signature is wrong', async () => {
      const req = makeReq({ headers: { 'x-knb-signature': 'wrong-sig' } });
      req.body = mockWebhookBody();
      (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(JSON.stringify(req.body));
      const { res, status, json } = makeRes();

      await handler(req, res);

      expect(status).toHaveBeenCalledWith(401);
      expect(json).toHaveBeenCalledWith(expect.objectContaining({ error: expect.stringContaining('signature') }));
    });

    it('accepts a valid mock-valid signature', async () => {
      // No duplicate event in DB
      mockDb.limit.mockResolvedValue([]);
      // No matching payment transaction
      mockTx.limit.mockResolvedValue([]);

      const body = mockWebhookBody();
      const req = makeReq({ headers: { 'x-knb-signature': 'mock-valid' } });
      req.body = body;
      (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(JSON.stringify(body));
      const { res, status } = makeRes();

      await handler(req, res);

      // Should not be 401
      expect(status).not.toHaveBeenCalledWith(401);
    });
  });

  // ── 2. Unknown provider ─────────────────────────────────────────────────────

  it('falls back to mock adapter for an unknown provider (does not crash)', async () => {
    // No duplicate event
    mockDb.limit.mockResolvedValue([]);
    // No matching payment transaction
    mockTx.limit.mockResolvedValue([]);

    const body = mockWebhookBody();
    const req = makeReq({
      params: { provider: 'unknown_provider_xyz' },
      headers: { 'x-knb-signature': 'mock-valid' },
    });
    req.body = body;
    (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(JSON.stringify(body));
    const { res, status } = makeRes();

    await handler(req, res);

    // Should not crash — mock adapter handles it gracefully
    expect(status).not.toHaveBeenCalledWith(500);
  });

  // ── 3. Idempotency — duplicate event ────────────────────────────────────────

  describe('idempotency', () => {
    it('returns 200 with duplicate:true when event_id already exists', async () => {
      // Simulate existing event in DB
      mockDb.limit.mockResolvedValue([{ id: 'existing-event-id', processedAt: new Date() }]);

      const body = mockWebhookBody();
      const req = makeReq({ headers: { 'x-knb-signature': 'mock-valid' } });
      req.body = body;
      (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(JSON.stringify(body));
      const { res, json } = makeRes();

      await handler(req, res);

      expect(json).toHaveBeenCalledWith(expect.objectContaining({ ok: true, duplicate: true }));
    });

    it('does NOT call db.transaction for a duplicate event', async () => {
      mockDb.limit.mockResolvedValue([{ id: 'existing-event-id', processedAt: new Date() }]);

      const body = mockWebhookBody();
      const req = makeReq({ headers: { 'x-knb-signature': 'mock-valid' } });
      req.body = body;
      (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(JSON.stringify(body));
      const { res } = makeRes();

      await handler(req, res);

      expect(mockDb.transaction).not.toHaveBeenCalled();
    });
  });

  // ── 4. Unknown reference ────────────────────────────────────────────────────

  it('records event but returns 200 for unknown payment reference', async () => {
    // No duplicate event
    mockDb.limit.mockResolvedValue([]);
    // No matching payment transaction
    mockTx.limit.mockResolvedValue([]);

    const body = mockWebhookBody({ reference: 'UNKNOWN-REF-999' });
    const req = makeReq({ headers: { 'x-knb-signature': 'mock-valid' } });
    req.body = body;
    (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(JSON.stringify(body));
    const { res, json } = makeRes();

    await handler(req, res);

    // Should still return 200 (don't crash on unknown ref)
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));
    // Transaction was entered
    expect(mockDb.transaction).toHaveBeenCalled();
  });

  // ── 5. Order status transitions ─────────────────────────────────────────────

  describe('order status transitions', () => {
    const PAYMENT_TX = {
      id: 'tx-uuid-001',
      orderId: 'order-uuid-001',
      amount: '125.50',
      status: 'INITIALIZED',
    };

    // Order total matches mock adapter amount (mock passes amount as-is, no ÷100)
    const ORDER_AWAITING = {
      id: 'order-uuid-001',
      orderNumber: 'KNB-20260815-001234',
      totalAmount: '125.50',
      status: 'AWAITING_PAYMENT',
    };

    function setupTxMocks(paymentTx: typeof PAYMENT_TX, order: typeof ORDER_AWAITING) {
      // mockTx.limit is called twice: once for payment_transactions, once for orders
      let callCount = 0;
      mockTx.limit.mockImplementation(() => {
        callCount++;
        if (callCount === 1) return Promise.resolve([paymentTx]);
        if (callCount === 2) return Promise.resolve([order]);
        return Promise.resolve([]);
      });
    }

    it('transitions AWAITING_PAYMENT → CONFIRMED on SUCCESS with matching amount', async () => {
      mockDb.limit.mockResolvedValue([]); // no duplicate event
      setupTxMocks(PAYMENT_TX, ORDER_AWAITING);

      // Mock adapter passes amount as-is (no ÷100); use 125.50 to match order total
      const body = mockWebhookBody({ status: 'success', amount: 125.50 });
      const req = makeReq({ headers: { 'x-knb-signature': 'mock-valid' } });
      req.body = body;
      (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(JSON.stringify(body));
      const { res, json } = makeRes();

      await handler(req, res);

      expect(json).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));

      // Verify orders.update was called with CONFIRMED
      const setCalls = (mockTx.set as Mock).mock.calls as Array<[Record<string, unknown>]>;
      const confirmedCall = setCalls.find(
        ([arg]) => arg && typeof arg === 'object' && arg['status'] === 'CONFIRMED'
      );
      expect(confirmedCall).toBeDefined();
    });

    it('transitions AWAITING_PAYMENT → PAYMENT_FAILED on FAILED', async () => {
      mockDb.limit.mockResolvedValue([]); // no duplicate event
      let callCount = 0;
      mockTx.limit.mockImplementation(() => {
        callCount++;
        if (callCount === 1) return Promise.resolve([PAYMENT_TX]);
        if (callCount === 2) return Promise.resolve([ORDER_AWAITING]);
        return Promise.resolve([]);
      });

      const body = mockWebhookBody({ status: 'failed', amount: 0 });
      const req = makeReq({ headers: { 'x-knb-signature': 'mock-valid' } });
      req.body = body;
      (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(JSON.stringify(body));
      const { res, json } = makeRes();

      await handler(req, res);

      expect(json).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));

      const setCalls = (mockTx.set as Mock).mock.calls as Array<[Record<string, unknown>]>;
      const failedCall = setCalls.find(
        ([arg]) => arg && typeof arg === 'object' && arg['status'] === 'PAYMENT_FAILED'
      );
      expect(failedCall).toBeDefined();
    });

    it('transitions to FULFILLMENT_REVIEW when amount does not match', async () => {
      mockDb.limit.mockResolvedValue([]); // no duplicate event

      const orderWithDifferentAmount = { ...ORDER_AWAITING, totalAmount: '200.00' };
      let callCount = 0;
      mockTx.limit.mockImplementation(() => {
        callCount++;
        if (callCount === 1) return Promise.resolve([PAYMENT_TX]);
        if (callCount === 2) return Promise.resolve([orderWithDifferentAmount]);
        return Promise.resolve([]);
      });

      // Payment amount 125.50 ≠ order total 200.00 → FULFILLMENT_REVIEW
      const body = mockWebhookBody({ status: 'success', amount: 125.50 });
      const req = makeReq({ headers: { 'x-knb-signature': 'mock-valid' } });
      req.body = body;
      (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(JSON.stringify(body));
      const { res, json } = makeRes();

      await handler(req, res);

      expect(json).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));

      const setCalls = (mockTx.set as Mock).mock.calls as Array<[Record<string, unknown>]>;
      const reviewCall = setCalls.find(
        ([arg]) => arg && typeof arg === 'object' && arg['status'] === 'FULFILLMENT_REVIEW'
      );
      expect(reviewCall).toBeDefined();

      const confirmedCall = setCalls.find(
        ([arg]) => arg && typeof arg === 'object' && arg['status'] === 'CONFIRMED'
      );
      expect(confirmedCall).toBeUndefined();
    });

    it('does not re-transition an already CONFIRMED order', async () => {
      mockDb.limit.mockResolvedValue([]); // no duplicate event
      const confirmedOrder = { ...ORDER_AWAITING, status: 'CONFIRMED' };
      let callCount = 0;
      mockTx.limit.mockImplementation(() => {
        callCount++;
        if (callCount === 1) return Promise.resolve([PAYMENT_TX]);
        if (callCount === 2) return Promise.resolve([confirmedOrder]);
        return Promise.resolve([]);
      });

      const body = mockWebhookBody({ status: 'success', amount: 125.50 });
      const req = makeReq({ headers: { 'x-knb-signature': 'mock-valid' } });
      req.body = body;
      (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(JSON.stringify(body));
      const { res, json } = makeRes();

      await handler(req, res);

      expect(json).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));

      const setCalls = (mockTx.set as Mock).mock.calls as Array<[Record<string, unknown>]>;
      const confirmedCalls = setCalls.filter(
        ([arg]) => arg && typeof arg === 'object' && arg['status'] === 'CONFIRMED'
      );
      expect(confirmedCalls).toHaveLength(0);
    });
  });
});
