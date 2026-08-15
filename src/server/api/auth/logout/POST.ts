/**
 * POST /api/auth/logout
 *
 * Invalidates the current session:
 *   1. Reads session cookie
 *   2. Deletes session record from database
 *   3. Clears the cookie
 *
 * Always returns 200 — even if no session exists (idempotent).
 */

import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { sessions } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { hashToken } from '../../../auth/crypto.js';
import { clearSessionCookie, SESSION_COOKIE_NAME } from '../../../auth/cookies.js';
import { writeAuditLog, getClientIp } from '../../../auth/audit.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  const ip = getClientIp(req);

  if (token && typeof token === 'string') {
    try {
      const tokenHash = hashToken(token);

      // Find session to get userId for audit log before deleting
      const sessionRows = await db
        .select({ id: sessions.id, userId: sessions.userId })
        .from(sessions)
        .where(eq(sessions.sessionTokenHash, tokenHash))
        .limit(1);

      if (sessionRows.length > 0) {
        await db.delete(sessions).where(eq(sessions.id, sessionRows[0].id));

        writeAuditLog({
          actorId: sessionRows[0].userId,
          action: 'AUTH_LOGOUT',
          resource: 'session',
          resourceId: sessionRows[0].id,
          ipAddress: ip,
        });
      }
    } catch (err) {
      // Log but don't fail — always clear the cookie
      console.error('auth.logout.error', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  clearSessionCookie(res);
  res.status(200).json({ message: 'Logged out successfully' });
}
