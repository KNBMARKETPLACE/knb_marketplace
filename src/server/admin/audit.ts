/**
 * Shared audit-log helper for all admin mutations.
 *
 * Every administrative action that mutates data MUST call writeAuditLog.
 * Sanitisation rules (no password_hash, mfa_secret, tokens, card data) are
 * enforced here — callers pass raw before/after objects and this function
 * strips the sensitive keys before persisting.
 */

import { db } from '../db/client.js';
import { auditLogs } from '../db/schema.js';
import type { Request } from 'express';
import { randomUUID } from 'crypto';

const SENSITIVE_KEYS = new Set([
  'passwordHash',
  'password_hash',
  'mfaSecret',
  'mfa_secret',
  'sessionTokenHash',
  'session_token_hash',
  'rawToken',
  'raw_token',
  'cardNumber',
  'card_number',
  'cvv',
  'apiKey',
  'api_key',
  'accessToken',
  'access_token',
]);

function sanitise(obj: unknown): unknown {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sanitise);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.has(k)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = sanitise(v);
    }
  }
  return out;
}

export interface AuditParams {
  actorId: string | null;
  action: string;
  resource: string;
  resourceId?: string | null;
  ipAddress?: string | null;
  diff?: { before?: unknown; after?: unknown } | null;
}

/**
 * Write an audit log entry. Fire-and-forget — never throws; logs to stderr on
 * failure so the primary operation is not blocked.
 */
export async function writeAuditLog(params: AuditParams): Promise<void> {
  try {
    const sanitisedDiff = params.diff
      ? { before: sanitise(params.diff.before), after: sanitise(params.diff.after) }
      : null;

    await db.insert(auditLogs).values({
      id: randomUUID(),
      actorId: params.actorId ?? null,
      action: params.action,
      resource: params.resource,
      resourceId: params.resourceId ?? null,
      ipAddress: params.ipAddress ?? null,
      diff: sanitisedDiff as Record<string, unknown> | null,
    });
  } catch (err) {
    console.error('audit.write.failed', { action: params.action, error: String(err) });
  }
}

/** Extract actor ID and IP from an authenticated Express request. */
export function auditContext(req: Request): { actorId: string | null; ipAddress: string | null } {
  const user = (req as Request & { user?: { id: string } }).user;
  return {
    actorId: user?.id ?? null,
    ipAddress: (req.ip ?? req.socket?.remoteAddress ?? null),
  };
}
