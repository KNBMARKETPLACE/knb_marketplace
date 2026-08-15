/**
 * Order Access Control & IDOR Prevention Tests
 *
 * Covers:
 *   1. GET /api/orders/:id — authenticated user can access own order
 *   2. GET /api/orders/:id — authenticated user CANNOT access another user's order (IDOR)
 *   3. GET /api/orders/:id — guest can access own order via ?guestEmail=
 *   4. GET /api/orders/:id — guest with wrong email is denied
 *   5. GET /api/orders/:id — OWNER role can access any order
 *   6. GET /api/orders/:id — ORDER_MANAGER role can access any order
 *   7. GET /api/orders/:id — unauthenticated request to user-owned order is denied
 *   8. GET /api/orders/:id — 404 for non-existent order
 *   9. POST /api/payments/initialize — ownership check prevents IDOR
 *  10. POST /api/payments/initialize — rejects order not in AWAITING_PAYMENT status
 */

import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import type { Request, Response } from 'express';

// ── DB mock ───────────────────────────────────────────────────────────────────

const mockDb = {
  select: vi.fn().mockReturnThis(),
  from: vi.fn().mockReturnThis(),
  where: vi.fn().mockReturnThis(),
  limit: vi.fn().mockResolvedValue([]),
  orderBy: vi.fn().mockResolvedValue([]),
  insert: vi.fn().mockReturnThis(),
  values: vi.fn().mockResolvedValue(undefined),
  update: vi.fn().mockReturnThis(),
  set: vi.fn().mockReturnThis(),
  where2: vi.fn().mockResolvedValue(undefined), // alias for update chain
};

vi.mock('../../db/client.js', () => ({ db: mockDb }));
vi.mock('#airo/secrets', () => ({ getSecret: vi.fn().mockReturnValue(null) }));

// ── Helpers ───────────────────────────────────────────────────────────────────

const USER_A = { id: '550e8400-e29b-41d4-a716-446655440010', email: 'a@knb.com', role: 'CUSTOMER', phone: '+233201111111' };
const USER_B = { id: '550e8400-e29b-41d4-a716-446655440011', email: 'b@knb.com', role: 'CUSTOMER', phone: '+233202222222' };
const OWNER  = { id: '550e8400-e29b-41d4-a716-446655440012', email: 'owner@knb.com', role: 'OWNER', phone: '+233203333333' };
const ORDER_MANAGER = { id: '550e8400-e29b-41d4-a716-446655440013', email: 'mgr@knb.com', role: 'ORDER_MANAGER', phone: '+233204444444' };

type OrderRow = {
  id: string;
  orderNumber: string;
  userId: string | null;
  guestEmail: string | null;
  currencyCode: string;
  subtotalAmount: string;
  discountAmount: string;
  shippingAmount: string;
  totalAmount: string;
  status: string;
  shippingAddressSnapshot: Record<string, unknown>;
  syncStatus: string;
  createdAt: Date;
  updatedAt: Date;
};

const SAMPLE_ORDER: OrderRow = {
  id: '550e8400-e29b-41d4-a716-446655440001',
  orderNumber: 'KNB-20260815-001234',
  userId: USER_A.id,
  guestEmail: null,
  currencyCode: 'GHS',
  subtotalAmount: '100.00',
  discountAmount: '0.00',
  shippingAmount: '15.00',
  totalAmount: '115.00',
  status: 'AWAITING_PAYMENT',
  shippingAddressSnapshot: { recipientName: 'Test User', region: 'Greater Accra' },
  syncStatus: 'PENDING',
  createdAt: new Date(),
  updatedAt: new Date(),
};

const GUEST_ORDER: OrderRow = {
  ...SAMPLE_ORDER,
  id: '550e8400-e29b-41d4-a716-446655440002',
  userId: null,
  guestEmail: 'guest@example.com',
};

function makeReq(overrides: Partial<Request> = {}): Request {
  return {
    params: {},
    query: {},
    headers: {},
    body: {},
    user: undefined,
    ...overrides,
  } as unknown as Request;
}

function makeRes() {
  const json = vi.fn();
  const status = vi.fn().mockImplementation((code: number) => {
    (res as unknown as { statusCode: number }).statusCode = code;
    return { json };
  });
  const res = { status, json, statusCode: 200 } as unknown as Response;
  return { res, status, json };
}

function setupOrderQuery(order: OrderRow | null) {
  // GET /api/orders/:id makes 4 sequential DB calls:
  //   1. select order   → .where().limit(1)   → [order] or []
  //   2. select items   → .where()            → []  (no limit/orderBy)
  //   3. select history → .where().orderBy()  → []
  //   4. select payments→ .where().orderBy()  → []
  //
  // Strategy: track select() call count; return the right value per call.
  let selectCallCount = 0;

  mockDb.select.mockImplementation(() => {
    selectCallCount++;
    const callNum = selectCallCount;

    const chain = {
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockImplementation(() => {
        if (callNum === 1) {
          // Order query — ends with .limit()
          return {
            limit: vi.fn().mockResolvedValue(order ? [order] : []),
          };
        }
        if (callNum === 2) {
          // Items query — ends with .where() directly (awaitable)
          return Promise.resolve([]);
        }
        // History / payments — ends with .orderBy()
        return {
          orderBy: vi.fn().mockResolvedValue([]),
        };
      }),
    };
    return chain;
  });
}

// ── GET /api/orders/:id ───────────────────────────────────────────────────────

describe('GET /api/orders/:id', () => {
  let handler: (req: Request, res: Response) => Promise<void>;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockDb.select.mockReturnThis();
    mockDb.from.mockReturnThis();
    mockDb.where.mockReturnThis();
    mockDb.limit.mockResolvedValue([]);
    mockDb.orderBy.mockResolvedValue([]);

    const mod = await import('../../api/orders/id/GET.js');
    handler = mod.default;
  });

  it('returns order data for the authenticated owner', async () => {
    setupOrderQuery(SAMPLE_ORDER);
    const req = makeReq({ params: { id: SAMPLE_ORDER.id }, user: USER_A as Request['user'] });
    const { res, status, json } = makeRes();

    await handler(req, res);

    // Should not be 403 or 404
    expect(status).not.toHaveBeenCalledWith(403);
    expect(status).not.toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ order: expect.objectContaining({ id: SAMPLE_ORDER.id }) })
    );
  });

  it('returns 403 when authenticated user tries to access another user\'s order (IDOR)', async () => {
    setupOrderQuery(SAMPLE_ORDER); // order belongs to USER_A
    const req = makeReq({ params: { id: SAMPLE_ORDER.id }, user: USER_B as Request['user'] });
    const { res, status } = makeRes();

    await handler(req, res);

    expect(status).toHaveBeenCalledWith(403);
  });

  it('returns 403 when unauthenticated request targets a user-owned order', async () => {
    setupOrderQuery(SAMPLE_ORDER);
    const req = makeReq({ params: { id: SAMPLE_ORDER.id }, user: undefined });
    const { res, status } = makeRes();

    await handler(req, res);

    expect(status).toHaveBeenCalledWith(403);
  });

  it('returns order for guest with correct guestEmail', async () => {
    setupOrderQuery(GUEST_ORDER);
    const req = makeReq({
      params: { id: GUEST_ORDER.id },
      query: { guestEmail: 'guest@example.com' },
      user: undefined,
    });
    const { res, status, json } = makeRes();

    await handler(req, res);

    expect(status).not.toHaveBeenCalledWith(403);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ order: expect.objectContaining({ id: GUEST_ORDER.id }) })
    );
  });

  it('returns 403 for guest with wrong email', async () => {
    setupOrderQuery(GUEST_ORDER);
    const req = makeReq({
      params: { id: GUEST_ORDER.id },
      query: { guestEmail: 'wrong@example.com' },
      user: undefined,
    });
    const { res, status } = makeRes();

    await handler(req, res);

    expect(status).toHaveBeenCalledWith(403);
  });

  it('returns 403 for guest with no email provided', async () => {
    setupOrderQuery(GUEST_ORDER);
    const req = makeReq({ params: { id: GUEST_ORDER.id }, user: undefined });
    const { res, status } = makeRes();

    await handler(req, res);

    expect(status).toHaveBeenCalledWith(403);
  });

  it('OWNER role can access any order regardless of userId', async () => {
    setupOrderQuery(SAMPLE_ORDER); // belongs to USER_A
    const req = makeReq({ params: { id: SAMPLE_ORDER.id }, user: OWNER as Request['user'] });
    const { res, status, json } = makeRes();

    await handler(req, res);

    expect(status).not.toHaveBeenCalledWith(403);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ order: expect.objectContaining({ id: SAMPLE_ORDER.id }) })
    );
  });

  it('ORDER_MANAGER role can access any order', async () => {
    setupOrderQuery(SAMPLE_ORDER);
    const req = makeReq({ params: { id: SAMPLE_ORDER.id }, user: ORDER_MANAGER as Request['user'] });
    const { res, status, json } = makeRes();

    await handler(req, res);

    expect(status).not.toHaveBeenCalledWith(403);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ order: expect.objectContaining({ id: SAMPLE_ORDER.id }) })
    );
  });

  it('returns 404 for a non-existent order', async () => {
    setupOrderQuery(null);
    const req = makeReq({ params: { id: 'non-existent-uuid' }, user: USER_A as Request['user'] });
    const { res, status } = makeRes();

    await handler(req, res);

    expect(status).toHaveBeenCalledWith(404);
  });

  it('response includes items, statusHistory, and payments arrays', async () => {
    setupOrderQuery(SAMPLE_ORDER);
    const req = makeReq({ params: { id: SAMPLE_ORDER.id }, user: USER_A as Request['user'] });
    const { res, json } = makeRes();

    await handler(req, res);

    const response = (json as Mock).mock.calls[0]?.[0] as Record<string, unknown>;
    expect(response).toHaveProperty('items');
    expect(response).toHaveProperty('statusHistory');
    expect(response).toHaveProperty('payments');
    expect(Array.isArray(response['items'])).toBe(true);
    expect(Array.isArray(response['statusHistory'])).toBe(true);
    expect(Array.isArray(response['payments'])).toBe(true);
  });

  it('does not expose guestEmail in the order response', async () => {
    setupOrderQuery(GUEST_ORDER);
    const req = makeReq({
      params: { id: GUEST_ORDER.id },
      query: { guestEmail: 'guest@example.com' },
      user: undefined,
    });
    const { res, json } = makeRes();

    await handler(req, res);

    const response = (json as Mock).mock.calls[0]?.[0] as Record<string, unknown>;
    const order = response?.['order'] as Record<string, unknown> | undefined;
    // guestEmail should not be in the order object (it's not selected)
    expect(order).not.toHaveProperty('guestEmail');
  });
});

// ── POST /api/payments/initialize — ownership & status guard ──────────────────

describe('POST /api/payments/initialize — access control', () => {
  let handler: (req: Request, res: Response) => Promise<void>;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockDb.select.mockReturnThis();
    mockDb.from.mockReturnThis();
    mockDb.where.mockReturnThis();
    mockDb.limit.mockResolvedValue([]);
    mockDb.orderBy.mockResolvedValue([]);
    mockDb.insert.mockReturnThis();
    mockDb.values.mockResolvedValue(undefined);

    const mod = await import('../../api/payments/initialize/POST.js');
    handler = mod.default;
  });

  it('returns 403 when user tries to initialize payment for another user\'s order', async () => {
    mockDb.limit.mockResolvedValue([SAMPLE_ORDER]); // order belongs to USER_A
    const req = makeReq({
      body: { orderId: SAMPLE_ORDER.id, provider: 'mock' },
      user: USER_B as Request['user'], // USER_B trying to pay for USER_A's order
    });
    const { res, status } = makeRes();

    await handler(req, res);

    expect(status).toHaveBeenCalledWith(403);
  });

  it('returns 403 for guest with wrong email on initialize', async () => {
    mockDb.limit.mockResolvedValue([GUEST_ORDER]);
    const req = makeReq({
      body: { orderId: GUEST_ORDER.id, guestEmail: 'wrong@example.com', provider: 'mock' },
      user: undefined,
    });
    const { res, status } = makeRes();

    await handler(req, res);

    expect(status).toHaveBeenCalledWith(403);
  });

  it('returns 422 when order status is not AWAITING_PAYMENT', async () => {
    const confirmedOrder = { ...SAMPLE_ORDER, status: 'CONFIRMED' };
    mockDb.limit.mockResolvedValue([confirmedOrder]);
    const req = makeReq({
      body: { orderId: SAMPLE_ORDER.id, provider: 'mock' },
      user: USER_A as Request['user'],
    });
    const { res, status } = makeRes();

    await handler(req, res);

    expect(status).toHaveBeenCalledWith(422);
  });

  it('returns 404 for non-existent order', async () => {
    mockDb.limit.mockResolvedValue([]);
    const req = makeReq({
      body: { orderId: '550e8400-e29b-41d4-a716-446655440099', provider: 'mock' },
      user: USER_A as Request['user'],
    });
    const { res, status } = makeRes();

    await handler(req, res);

    expect(status).toHaveBeenCalledWith(404);
  });

  it('returns 400 for invalid orderId (not a UUID)', async () => {
    const req = makeReq({
      body: { orderId: 'not-a-uuid', provider: 'mock' },
      user: USER_A as Request['user'],
    });
    const { res, status } = makeRes();

    await handler(req, res);

    expect(status).toHaveBeenCalledWith(400);
  });

  it('returns checkoutUrl and reference for valid owned order', async () => {
    mockDb.limit.mockResolvedValue([SAMPLE_ORDER]);
    const req = makeReq({
      body: { orderId: SAMPLE_ORDER.id, provider: 'mock' },
      user: USER_A as Request['user'],
      protocol: 'https',
      get: vi.fn().mockReturnValue('knbqt.com'),
    });
    const { res, json } = makeRes();

    await handler(req, res);

    const response = (json as Mock).mock.calls[0]?.[0] as Record<string, unknown>;
    expect(response).toHaveProperty('checkoutUrl');
    expect(response).toHaveProperty('reference');
    expect(response).toHaveProperty('provider');
    expect(response['provider']).toBe('mock');
  });
});
