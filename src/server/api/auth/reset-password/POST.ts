/**
 * POST /api/auth/reset-password
 *
 * Completes a password reset using a valid token.
 *
 * Flow:
 *   1. Validate token + new password
 *   2. Look up token hash in auth_tokens (must be PASSWORD_RESET, unexpired, unused)
 *   3. Hash new password
 *   4. Update user.password_hash
 *   5. Mark token as used (set used_at)
 *   6. Invalidate ALL active sessions for this user (security: force re-login)
 *   7. Write audit log
 */

import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { users, authTokens, sessions } from '../../../db/schema.js';
import { eq, and, gt, isNull } from 'drizzle-orm';
import { hashPassword, hashToken } from '../../../auth/crypto.js';
import { resetPasswordSchema, parseBody } from '../../../auth/validation.js';
import { writeAuditLog, getClientIp } from '../../../auth/audit.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  const parsed = parseBody(resetPasswordSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error, fieldErrors: parsed.fieldErrors });
    return;
  }

  const { token, password } = parsed.data;
  const ip = getClientIp(req);

  try {
    const tokenHash = hashToken(token);
    const now = new Date();

    // Find valid, unused, unexpired reset token
    const tokenRows = await db
      .select({
        id: authTokens.id,
        userId: authTokens.userId,
        usedAt: authTokens.usedAt,
      })
      .from(authTokens)
      .where(
        and(
          eq(authTokens.tokenHash, tokenHash),
          eq(authTokens.type, 'PASSWORD_RESET'),
          gt(authTokens.expiresAt, now),
          isNull(authTokens.usedAt)
        )
      )
      .limit(1);

    if (tokenRows.length === 0) {
      writeAuditLog({
        actorId: null,
        action: 'AUTH_PASSWORD_RESET_FAILED',
        resource: 'auth_token',
        resourceId: null,
        ipAddress: ip,
        diff: { reason: 'invalid_or_expired_token' },
      });
      res.status(400).json({ error: 'Reset link is invalid or has expired. Please request a new one.' });
      return;
    }

    const tokenRecord = tokenRows[0];
    const newPasswordHash = await hashPassword(password);

    // Update password
    await db
      .update(users)
      .set({ passwordHash: newPasswordHash, updatedAt: now })
      .where(eq(users.id, tokenRecord.userId));

    // Mark token as used (single-use enforcement)
    await db
      .update(authTokens)
      .set({ usedAt: now })
      .where(eq(authTokens.id, tokenRecord.id));

    // Invalidate ALL active sessions — force re-login on all devices
    await db.delete(sessions).where(eq(sessions.userId, tokenRecord.userId));

    writeAuditLog({
      actorId: tokenRecord.userId,
      action: 'AUTH_PASSWORD_RESET_SUCCESS',
      resource: 'user',
      resourceId: tokenRecord.userId,
      ipAddress: ip,
      diff: { sessionsInvalidated: true },
    });

    res.status(200).json({ message: 'Password reset successfully. Please log in with your new password.' });
  } catch (err) {
    console.error('auth.reset-password.error', {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({ error: 'Password reset failed. Please try again.' });
  }
}
