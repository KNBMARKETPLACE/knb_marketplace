/**
 * Unit tests for the audit log helper.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mock the DB ───────────────────────────────────────────────────────────────
// Factories must not reference top-level variables (vi.mock is hoisted).
// We use vi.hoisted() to create the mocks before the factory runs.
const { mockInsert, mockValues } = vi.hoisted(() => {
  const mockValues = vi.fn().mockResolvedValue(undefined);
  const mockInsert = vi.fn().mockReturnValue({ values: mockValues });
  return { mockInsert, mockValues };
});

vi.mock('../../db/client.js', () => ({
  db: {
    insert: mockInsert,
  },
}));

vi.mock('../../db/schema.js', () => ({
  auditLogs: { _: 'auditLogs' },
}));

// ── Import after mocks ────────────────────────────────────────────────────────
import { writeAuditLog, auditContext } from '../audit.js';
import type { Request } from 'express';

describe('writeAuditLog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockValues.mockResolvedValue(undefined);
    mockInsert.mockReturnValue({ values: mockValues });
  });

  it('inserts an audit log entry with all fields', async () => {
    await writeAuditLog({
      actorId: 'actor-uuid',
      action: 'ORDER_STATUS_UPDATE',
      resource: 'orders',
      resourceId: 'order-uuid',
      ipAddress: '127.0.0.1',
      diff: { before: { status: 'CONFIRMED' }, after: { status: 'PROCESSING' } },
    });

    expect(mockInsert).toHaveBeenCalledTimes(1);
    expect(mockValues).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'actor-uuid',
        action: 'ORDER_STATUS_UPDATE',
        resource: 'orders',
        resourceId: 'order-uuid',
        ipAddress: '127.0.0.1',
      })
    );
  });

  it('sanitises sensitive keys from diff before persisting', async () => {
    await writeAuditLog({
      actorId: 'actor-uuid',
      action: 'USER_UPDATE',
      resource: 'users',
      diff: {
        before: { email: 'a@b.com', passwordHash: 'bcrypt-hash', mfaSecret: 'TOTP_SECRET' },
        after: { email: 'new@b.com', passwordHash: 'new-hash', mfaSecret: 'NEW_SECRET' },
      },
    });

    const callArg = mockValues.mock.calls[0][0] as { diff: { before: Record<string, unknown>; after: Record<string, unknown> } };
    expect(callArg.diff.before['passwordHash']).toBe('[REDACTED]');
    expect(callArg.diff.before['mfaSecret']).toBe('[REDACTED]');
    expect(callArg.diff.before['email']).toBe('a@b.com');
    expect(callArg.diff.after['passwordHash']).toBe('[REDACTED]');
    expect(callArg.diff.after['mfaSecret']).toBe('[REDACTED]');
    expect(callArg.diff.after['email']).toBe('new@b.com');
  });

  it('handles null diff gracefully', async () => {
    await writeAuditLog({
      actorId: null,
      action: 'SYSTEM_ACTION',
      resource: 'system',
      diff: null,
    });

    const callArg = mockValues.mock.calls[0][0] as { diff: null };
    expect(callArg.diff).toBeNull();
  });

  it('does not throw when DB insert fails (fire-and-forget)', async () => {
    mockValues.mockRejectedValueOnce(new Error('DB connection lost'));

    await expect(
      writeAuditLog({ actorId: null, action: 'TEST', resource: 'test' })
    ).resolves.not.toThrow();
  });
});

describe('auditContext', () => {
  it('extracts actorId and ipAddress from authenticated request', () => {
    const req = {
      user: { id: 'user-uuid-123' },
      ip: '192.168.1.1',
      socket: { remoteAddress: '192.168.1.1' },
    } as unknown as Request;

    const ctx = auditContext(req);
    expect(ctx.actorId).toBe('user-uuid-123');
    expect(ctx.ipAddress).toBe('192.168.1.1');
  });

  it('returns null actorId for unauthenticated request', () => {
    const req = { ip: '10.0.0.1', socket: { remoteAddress: '10.0.0.1' } } as unknown as Request;
    const ctx = auditContext(req);
    expect(ctx.actorId).toBeNull();
    expect(ctx.ipAddress).toBe('10.0.0.1');
  });
});
