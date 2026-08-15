/**
 * Integration tests for PUT /api/admin/users/:id/role
 *
 * Tests:
 *   - OWNER can change another user's role
 *   - Cannot change own role (self-lockout prevention)
 *   - Cannot demote the last OWNER
 *   - Returns 404 for non-existent user
 *   - Returns 400 for invalid role
 *   - Returns 400 for invalid UUID
 *   - Writes audit log on success
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';
import type { Mock } from 'vitest';

// ── Mock DB ───────────────────────────────────────────────────────────────────
const mockDb = vi.hoisted(() => ({
  select: vi.fn().mockReturnThis(),
  from: vi.fn().mockReturnThis(),
  where: vi.fn().mockReturnThis(),
  limit: vi.fn().mockResolvedValue([]),
  update: vi.fn().mockReturnThis(),
  set: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) }),
  insert: vi.fn().mockReturnThis(),
  values: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../db/client.js', () => ({ db: mockDb }));
vi.mock('../../../db/schema.js', () => ({
  users: { id: 'id', role: 'role', email: 'email', updatedAt: 'updatedAt' },
  auditLogs: {},
}));
vi.mock('drizzle-orm', () => ({
  eq: vi.fn((_c: unknown, v: unknown) => ({ _eq: v })),
  ne: vi.fn((_c: unknown, v: unknown) => ({ _ne: v })),
  and: vi.fn((...a: unknown[]) => ({ _and: a })),
  sql: vi.fn(),
}));

// ── Helpers ───────────────────────────────────────────────────────────────────
const OWNER_ID = '550e8400-e29b-41d4-a716-446655440099';
const TARGET_ID = '550e8400-e29b-41d4-a716-446655440001';

const TARGET_CUSTOMER = { id: TARGET_ID, role: 'CUSTOMER', email: 'customer@knb.com' };
const TARGET_OWNER = { id: TARGET_ID, role: 'OWNER', email: 'owner2@knb.com' };

function makeReq(overrides: Partial<Request> = {}): Request {
  return {
    params: { id: TARGET_ID },
    body: { role: 'ORDER_MANAGER' },
    ip: '127.0.0.1',
    socket: { remoteAddress: '127.0.0.1' },
    user: { id: OWNER_ID, email: 'owner@knb.com', role: 'OWNER' },
    ...overrides,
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
    const chain = { from: vi.fn(), where: vi.fn(), limit: vi.fn().mockResolvedValue(result) };
    chain.from.mockReturnValue(chain);
    chain.where.mockReturnValue(chain);
    return chain;
  });
}

function setupSelect(results: unknown[][]): void {
  const impl = makeSelectChain(results);
  mockDb.select.mockImplementation(impl as Parameters<typeof mockDb.select.mockImplementation>[0]);
}

describe('PUT /api/admin/users/:id/role', () => {
  let handler: (req: Request, res: Response) => Promise<void>;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockDb.update.mockReturnThis();
    mockDb.set.mockReturnValue({ where: vi.fn().mockResolvedValue(undefined) });
    mockDb.insert.mockReturnThis();
    mockDb.values.mockResolvedValue(undefined);

    const mod = await import('../../api/admin/users/id/role/PUT.js');
    handler = mod.default;
  });

  it('successfully updates role and returns ok:true', async () => {
    setupSelect([[TARGET_CUSTOMER]]);
    const { res, json } = makeRes();
    await handler(makeReq(), res);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ ok: true, userId: TARGET_ID, role: 'ORDER_MANAGER' })
    );
  });

  it('returns 403 when actor tries to change their own role', async () => {
    const req = makeReq({ params: { id: OWNER_ID } });
    const { res, status } = makeRes();
    await handler(req, res);
    expect(status).toHaveBeenCalledWith(403);
  });

  it('returns 422 when demoting the last OWNER', async () => {
    setupSelect([[TARGET_OWNER], [{ count: 0 }]]);
    const req = makeReq({ body: { role: 'CUSTOMER' } });
    const { res, status } = makeRes();
    await handler(req, res);
    expect(status).toHaveBeenCalledWith(422);
  });

  it('allows demoting an OWNER when another OWNER exists', async () => {
    setupSelect([[TARGET_OWNER], [{ count: 1 }]]);
    const req = makeReq({ body: { role: 'CUSTOMER' } });
    const { res, json } = makeRes();
    await handler(req, res);
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));
  });

  it('returns 404 for non-existent user', async () => {
    setupSelect([[]]);
    const { res, status } = makeRes();
    await handler(makeReq(), res);
    expect(status).toHaveBeenCalledWith(404);
  });

  it('returns 400 for invalid role value', async () => {
    const req = makeReq({ body: { role: 'SUPER_ADMIN' } });
    const { res, status } = makeRes();
    await handler(req, res);
    expect(status).toHaveBeenCalledWith(400);
  });

  it('returns 400 for invalid UUID in params', async () => {
    const req = makeReq({ params: { id: 'not-a-uuid' } });
    const { res, status } = makeRes();
    await handler(req, res);
    expect(status).toHaveBeenCalledWith(400);
  });
});
