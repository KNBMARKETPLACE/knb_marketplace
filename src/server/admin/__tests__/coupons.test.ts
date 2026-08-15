/**
 * Integration tests for admin coupon endpoints.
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
  offset: vi.fn(),
  orderBy: vi.fn(),
  insert: vi.fn(),
  values: vi.fn(),
}));

vi.mock('../../../db/client.js', () => ({ db: mockDb }));
vi.mock('../../../db/schema.js', () => ({
  coupons: { id: 'id', code: 'code', isActive: 'isActive', createdAt: 'createdAt' },
  auditLogs: {},
}));
vi.mock('drizzle-orm', () => ({
  eq: vi.fn((_c: unknown, v: unknown) => ({ _eq: v })),
  and: vi.fn((...a: unknown[]) => ({ _and: a })),
  desc: vi.fn(),
  sql: vi.fn(),
}));

// ── Helpers ───────────────────────────────────────────────────────────────────
function makeReq(body: Record<string, unknown> = {}): Request {
  return {
    body: {
      code: 'SUMMER25',
      type: 'PERCENT',
      value: 25,
      validFrom: '2026-08-01T00:00:00.000Z',
      validUntil: '2026-12-31T23:59:59.000Z',
      ...body,
    },
    query: {},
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

function makeChain(result: unknown[]) {
  const chain = {
    from: vi.fn(),
    where: vi.fn(),
    limit: vi.fn().mockResolvedValue(result),
    orderBy: vi.fn(),
    offset: vi.fn().mockResolvedValue(result),
  };
  chain.from.mockReturnValue(chain);
  chain.where.mockReturnValue(chain);
  chain.orderBy.mockReturnValue(chain);
  return chain;
}

const SAMPLE_COUPON = {
  id: '550e8400-e29b-41d4-a716-446655440010',
  code: 'SUMMER25',
  type: 'PERCENT',
  value: '25.00',
  isActive: true,
  validFrom: new Date('2026-08-01'),
  validUntil: new Date('2026-12-31'),
  usesCount: 0,
  maxUses: null,
  minOrderAmount: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

// ── POST tests ────────────────────────────────────────────────────────────────
describe('POST /api/admin/coupons', () => {
  let handler: (req: Request, res: Response) => Promise<void>;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockDb.insert.mockReturnValue({ values: vi.fn().mockResolvedValue(undefined) });

    const mod = await import('../../api/admin/coupons/POST.js');
    handler = mod.default;
  });

  it('creates a coupon and returns 201 with coupon data', async () => {
    mockDb.select
      .mockReturnValueOnce(makeChain([]))             // uniqueness check → empty
      .mockReturnValueOnce(makeChain([SAMPLE_COUPON])); // fetch created

    const { res, status, json } = makeRes();
    await handler(makeReq(), res);

    expect(status).toHaveBeenCalledWith(201);
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));
  });

  it('returns 409 when coupon code already exists', async () => {
    mockDb.select.mockReturnValueOnce(makeChain([SAMPLE_COUPON]));

    const { res, status } = makeRes();
    await handler(makeReq(), res);

    expect(status).toHaveBeenCalledWith(409);
  });

  it('returns 400 for PERCENT value > 100', async () => {
    const { res, status } = makeRes();
    await handler(makeReq({ type: 'PERCENT', value: 150 }), res);
    expect(status).toHaveBeenCalledWith(400);
  });

  it('returns 400 when validUntil is before validFrom', async () => {
    const { res, status } = makeRes();
    await handler(
      makeReq({ validFrom: '2026-12-31T00:00:00.000Z', validUntil: '2026-01-01T00:00:00.000Z' }),
      res
    );
    expect(status).toHaveBeenCalledWith(400);
  });

  it('returns 400 for lowercase coupon code', async () => {
    const { res, status } = makeRes();
    await handler(makeReq({ code: 'summer25' }), res);
    expect(status).toHaveBeenCalledWith(400);
  });

  it('returns 400 for negative value', async () => {
    const { res, status } = makeRes();
    await handler(makeReq({ value: -5 }), res);
    expect(status).toHaveBeenCalledWith(400);
  });
});

// ── GET tests ─────────────────────────────────────────────────────────────────
describe('GET /api/admin/coupons', () => {
  let handler: (req: Request, res: Response) => Promise<void>;

  beforeEach(async () => {
    vi.clearAllMocks();

    const mod = await import('../../api/admin/coupons/GET.js');
    handler = mod.default;
  });

  it('returns paginated coupon list', async () => {
    // Two parallel selects: rows (ends with .offset) + count (ends with .limit)
    const rowsChain = makeChain([SAMPLE_COUPON]);
    const countChain = makeChain([{ count: 1 }]);
    mockDb.select
      .mockReturnValueOnce(rowsChain)
      .mockReturnValueOnce(countChain);

    const req = { query: {}, ip: '127.0.0.1' } as unknown as Request;
    const { res, json } = makeRes();
    await handler(req, res);

    const result = (json as Mock).mock.calls[0][0] as { data: unknown[]; pagination: unknown };
    expect(result).toHaveProperty('data');
    expect(result).toHaveProperty('pagination');
  });

  it('returns 400 for invalid active filter value', async () => {
    const req = { query: { active: 'maybe' }, ip: '127.0.0.1' } as unknown as Request;
    const { res, status } = makeRes();
    await handler(req, res);
    expect(status).toHaveBeenCalledWith(400);
  });
});
