/**
 * RBAC enforcement tests for admin endpoints.
 *
 * These tests verify that the middleware correctly blocks non-privileged roles
 * from accessing sensitive admin operations. We test the middleware layer
 * directly rather than re-testing handler logic.
 */

import { describe, it, expect, vi } from 'vitest';
import type { Request, Response, NextFunction } from 'express';

// ── Import the real middleware ─────────────────────────────────────────────────
// We mock the DB so session lookup works without a real database.
const mockDb = vi.hoisted(() => ({
  select: vi.fn().mockReturnThis(),
  from: vi.fn().mockReturnThis(),
  where: vi.fn().mockReturnThis(),
  limit: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../db/client.js', () => ({ db: mockDb }));
vi.mock('../../db/schema.js', () => ({
  sessions: {},
  users: {},
  auditLogs: {},
}));
vi.mock('drizzle-orm', () => ({
  eq: vi.fn(),
  and: vi.fn(),
  gt: vi.fn(),
}));

import { requireRole } from '../../auth/middleware.js';

function makeReq(role: string | null): Request {
  return {
    user: role ? { id: 'user-uuid', email: 'test@knb.com', role } : undefined,
    cookies: {},
    ip: '127.0.0.1',
  } as unknown as Request;
}

function makeRes(): { res: Response; status: ReturnType<typeof vi.fn>; json: ReturnType<typeof vi.fn> } {
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  return { res: { status, json } as unknown as Response, status, json };
}

describe('requireRole middleware', () => {
  it('allows OWNER through OWNER-only gate', () => {
    const next = vi.fn();
    const middleware = requireRole(['OWNER']);
    middleware(makeReq('OWNER'), makeRes().res, next as NextFunction);
    expect(next).toHaveBeenCalled();
  });

  it('blocks CUSTOMER from OWNER-only gate', () => {
    const next = vi.fn();
    const { res, status } = makeRes();
    const middleware = requireRole(['OWNER']);
    middleware(makeReq('CUSTOMER'), res, next as NextFunction);
    expect(next).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(403);
  });

  it('blocks ORDER_MANAGER from OWNER-only gate', () => {
    const next = vi.fn();
    const { res, status } = makeRes();
    const middleware = requireRole(['OWNER']);
    middleware(makeReq('ORDER_MANAGER'), res, next as NextFunction);
    expect(next).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(403);
  });

  it('allows ORDER_MANAGER through OWNER+ORDER_MANAGER gate', () => {
    const next = vi.fn();
    const middleware = requireRole(['OWNER', 'ORDER_MANAGER']);
    middleware(makeReq('ORDER_MANAGER'), makeRes().res, next as NextFunction);
    expect(next).toHaveBeenCalled();
  });

  it('allows MARKETING_MANAGER through OWNER+MARKETING_MANAGER gate', () => {
    const next = vi.fn();
    const middleware = requireRole(['OWNER', 'MARKETING_MANAGER']);
    middleware(makeReq('MARKETING_MANAGER'), makeRes().res, next as NextFunction);
    expect(next).toHaveBeenCalled();
  });

  it('blocks unauthenticated request (no user on req)', () => {
    const next = vi.fn();
    const { res, status } = makeRes();
    const middleware = requireRole(['OWNER']);
    middleware(makeReq(null), res, next as NextFunction);
    expect(next).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(401);
  });

  it('blocks CUSTOMER_SUPPORT from ORDER_MANAGER gate', () => {
    const next = vi.fn();
    const { res, status } = makeRes();
    const middleware = requireRole(['OWNER', 'ORDER_MANAGER']);
    middleware(makeReq('CUSTOMER_SUPPORT'), res, next as NextFunction);
    expect(next).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(403);
  });
});
