/**
 * Integration tests for PUT /api/admin/orders/:id/status
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';
import type { Mock } from 'vitest';

// ── Mock DB (Phase 7 pattern — top-level const, factory references it lazily) ─
const mockTx = {
  update: vi.fn().mockReturnThis(),
  set: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) }),
  insert: vi.fn().mockReturnThis(),
  values: vi.fn().mockResolvedValue(undefined),
};

const mockDb = {
  select: vi.fn(),
  update: vi.fn().mockReturnThis(),
  set: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) }),
  insert: vi.fn().mockReturnThis(),
  values: vi.fn().mockResolvedValue(undefined),
  transaction: vi.fn().mockImplementation(async (fn: (tx: typeof mockTx) => Promise<void>) => {
    await fn(mockTx);
  }),
};

vi.mock('../../../db/client.js', () => ({ db: mockDb }));
// Do NOT mock drizzle-orm or db/schema — let them use real implementations
// (the chain mock handles the query results)

// ── Helpers ───────────────────────────────────────────────────────────────────
function makeChain(result: unknown[]) {
  const chain = { from: vi.fn(), where: vi.fn(), limit: vi.fn().mockResolvedValue(result) };
  chain.from.mockReturnValue(chain);
  chain.where.mockReturnValue(chain);
  return chain;
}

function makeReq(overrides: Partial<Request> = {}): Request {
  return {
    params: { id: '550e8400-e29b-41d4-a716-446655440001' },
    body: { status: 'PROCESSING', note: 'Picked and packed' },
    ip: '127.0.0.1',
    socket: { remoteAddress: '127.0.0.1' },
    user: { id: '550e8400-e29b-41d4-a716-446655440099', email: 'owner@knb.com', role: 'OWNER' },
    ...overrides,
  } as unknown as Request;
}

function makeRes(): { res: Response; status: Mock; json: Mock } {
  const json = vi.fn();
  const status = vi.fn().mockImplementation(() => ({ json }));
  return { res: { status, json } as unknown as Response, status, json };
}

const CONFIRMED_ORDER = {
  id: '550e8400-e29b-41d4-a716-446655440001',
  orderNumber: 'KNB-20260815-001234',
  status: 'CONFIRMED',
};

describe('PUT /api/admin/orders/:id/status', () => {
  let handler: (req: Request, res: Response) => Promise<void>;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockDb.update.mockReturnThis();
    mockDb.set.mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
    mockDb.insert.mockReturnThis();
    mockDb.values.mockResolvedValue(undefined);
    mockDb.transaction.mockImplementation(async (fn: (tx: typeof mockTx) => Promise<void>) => {
      await fn(mockTx);
    });
    mockTx.update.mockReturnThis();
    mockTx.set.mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
    mockTx.insert.mockReturnThis();
    mockTx.values.mockResolvedValue(undefined);

    const mod = await import('../../api/admin/orders/id/status/PUT.js');
    handler = mod.default;
  });

  it('transitions CONFIRMED → PROCESSING and returns ok:true', async () => {
    const chain = makeChain([CONFIRMED_ORDER]);
    mockDb.select.mockReturnValue(chain);

    // Debug: verify the mock chain works
    const debugResult = await mockDb.select({}).from('t').where('w').limit(1);
    if (!Array.isArray(debugResult) || debugResult.length === 0) {
      throw new Error(`Mock chain broken: select returned ${JSON.stringify(debugResult)}`);
    }

    const req = makeReq({ body: { status: 'PROCESSING', note: 'Packing now' } });
    const { res, json } = makeRes();

    await handler(req, res);

    expect(json).toHaveBeenCalledWith(expect.objectContaining({ ok: true, status: 'PROCESSING' }));
  });

  it('writes a status history entry inside the transaction', async () => {
    mockDb.select.mockReturnValue(makeChain([CONFIRMED_ORDER]));
    const req = makeReq({ body: { status: 'PROCESSING' } });
    const { res } = makeRes();

    await handler(req, res);

    expect(mockTx.insert).toHaveBeenCalled();
    expect(mockTx.values).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'PROCESSING', orderId: CONFIRMED_ORDER.id })
    );
  });

  it('returns 422 for invalid transition CONFIRMED → DELIVERED', async () => {
    mockDb.select.mockReturnValue(makeChain([CONFIRMED_ORDER]));
    const req = makeReq({ body: { status: 'DELIVERED' } });
    const { res, status, json } = makeRes();

    await handler(req, res);

    expect(status).toHaveBeenCalledWith(422);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ error: expect.stringContaining('transition') })
    );
  });

  it('includes allowed transitions in 422 response', async () => {
    mockDb.select.mockReturnValue(makeChain([CONFIRMED_ORDER]));
    const req = makeReq({ body: { status: 'DELIVERED' } });
    const { res, json } = makeRes();

    await handler(req, res);

    const call = (json as Mock).mock.calls[0][0] as { allowed: string[] };
    expect(call.allowed).toContain('PROCESSING');
    expect(call.allowed).toContain('CANCELLED');
  });

  it('returns 404 for non-existent order', async () => {
    mockDb.select.mockReturnValue(makeChain([]));
    const { res, status } = makeRes();

    await handler(makeReq(), res);

    expect(status).toHaveBeenCalledWith(404);
  });

  it('returns 400 for invalid UUID', async () => {
    const req = makeReq({ params: { id: 'not-a-uuid' } });
    const { res, status } = makeRes();

    await handler(req, res);

    expect(status).toHaveBeenCalledWith(400);
  });

  it('returns 400 when status is missing from body', async () => {
    const req = makeReq({ body: {} });
    const { res, status } = makeRes();

    await handler(req, res);

    expect(status).toHaveBeenCalledWith(400);
  });
});
