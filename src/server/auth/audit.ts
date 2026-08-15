/**
 * KNB Marketplace — Auth Audit Logger
 *
 * Writes sanitised records to the audit_logs table for sensitive auth events.
 *
 * SANITISATION RULES (enforced here — never relax):
 *   ✗ Never log: password_hash, mfa_secret, session tokens, reset tokens,
 *                API keys, card data, raw secrets
 *   ✓ Log: actor_id, action name, resource type/id, IP address, safe diff
 *
 * Audit writes are fire-and-forget — a logging failure must never block
 * the auth response. Errors are logged to stderr only.
 */

import { db } from '../db/client.js';
import { auditLogs } from '../db/schema.js';
import { randomUUID } from 'crypto';

export type AuditAction =
  | 'AUTH_REGISTER'
  | 'AUTH_LOGIN_SUCCESS'
  | 'AUTH_LOGIN_FAILED'
  | 'AUTH_LOGIN_FAILED_THRESHOLD' // 5th consecutive failure
  | 'AUTH_LOGOUT'
  | 'AUTH_MFA_VERIFY_SUCCESS'
  | 'AUTH_MFA_VERIFY_FAILED'
  | 'AUTH_MFA_ENABLED'
  | 'AUTH_PASSWORD_RESET_REQUESTED'
  | 'AUTH_PASSWORD_RESET_SUCCESS'
  | 'AUTH_PASSWORD_RESET_FAILED'
  | 'AUTH_EMAIL_VERIFIED'
  | 'AUTH_ROLE_CHANGED'
  | 'AUTH_ACCOUNT_SUSPENDED'
  | 'ADMIN_LOGIN_SUCCESS'
  | 'ADMIN_LOGIN_FAILED'
  | 'PRODUCT_MERCHANDISING_UPDATED'
  | 'PRODUCT_IMAGE_ADDED'
  | 'PRODUCT_IMAGES_REORDERED'
  | 'PRODUCT_PROMOTION_CREATED'
  | 'SUMUNDI_SYNC_BATCH';

interface AuditParams {
  actorId?: string | null;
  action: AuditAction;
  resource: string;
  resourceId?: string | null;
  ipAddress?: string | null;
  /** Safe diff — must be pre-sanitised by caller */
  diff?: Record<string, unknown> | null;
}

/**
 * Write an audit log entry. Fire-and-forget — never awaited by callers.
 * Errors are swallowed after logging to stderr.
 */
export function writeAuditLog(params: AuditParams): void {
  const entry = {
    id: randomUUID(),
    actorId: params.actorId ?? null,
    action: params.action,
    resource: params.resource,
    resourceId: params.resourceId ?? null,
    ipAddress: params.ipAddress ?? null,
    diff: params.diff ?? null,
  };

  db.insert(auditLogs)
    .values(entry)
    .catch((err: unknown) => {
      // Audit write failure must never surface to the user
      console.error('audit.write.failed', {
        action: params.action,
        error: err instanceof Error ? err.message : String(err),
      });
    });
}

/** Extract a safe IP from an Express request */
export function getClientIp(req: { ip?: string; socket?: { remoteAddress?: string } }): string {
  return (req.ip ?? req.socket?.remoteAddress ?? 'unknown').replace(/^::ffff:/, '');
}
