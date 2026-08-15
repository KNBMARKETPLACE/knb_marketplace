/**
 * POST /api/auth/mfa/verify
 *
 * Completes MFA verification for privileged accounts.
 * Validates the TOTP code against the stored mfa_secret.
 * On success: upgrades the challenge session to a full authenticated session.
 */

import type { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { createHash } from 'crypto';
import { db } from '../../../../db/client.js';
import { users, sessions } from '../../../../db/schema.js';
import { eq, and, gt } from 'drizzle-orm';
import {
  verifyTotpCode,
  generateSessionToken,
  sessionExpiresAt,
} from '../../../../auth/crypto.js';
import { mfaVerifySchema, parseBody } from '../../../../auth/validation.js';
import {
  setSessionCookie,
  clearMfaChallengeCookie,
  MFA_CHALLENGE_COOKIE_NAME,
} from '../../../../auth/cookies.js';
import { writeAuditLog, getClientIp } from '../../../../auth/audit.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  const parsed = parseBody(mfaVerifySchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error, fieldErrors: parsed.fieldErrors });
    return;
  }

  const { totpCode } = parsed.data;
  const ip = getClientIp(req);

  // Read challenge token from cookie
  const challengeToken = req.cookies?.[MFA_CHALLENGE_COOKIE_NAME];
  if (!challengeToken || typeof challengeToken !== 'string') {
    res.status(401).json({ error: 'MFA challenge expired or not found. Please log in again.' });
    return;
  }

  try {
    const challengeHash = createHash('sha256').update(challengeToken).digest('hex');
    const now = new Date();

    // Find the challenge session
    const challengeRows = await db
      .select({
        sessionId: sessions.id,
        userId: sessions.userId,
        userAgent: sessions.userAgent,
      })
      .from(sessions)
      .where(
        and(
          eq(sessions.sessionTokenHash, challengeHash),
          gt(sessions.expiresAt, now)
        )
      )
      .limit(1);

    if (challengeRows.length === 0) {
      res.status(401).json({ error: 'MFA challenge expired. Please log in again.' });
      return;
    }

    const challenge = challengeRows[0];

    // Verify it's actually a challenge session (not a full session)
    if (!challenge.userAgent?.startsWith('mfa:challenge')) {
      res.status(401).json({ error: 'Invalid challenge token.' });
      return;
    }

    // Load user with mfa_secret
    const userRows = await db
      .select()
      .from(users)
      .where(eq(users.id, challenge.userId))
      .limit(1);

    if (userRows.length === 0 || !userRows[0].isActive) {
      res.status(401).json({ error: 'Account not found or suspended.' });
      return;
    }

    const user = userRows[0];

    if (!user.mfaEnabled || !user.mfaSecret) {
      res.status(400).json({ error: 'MFA is not configured for this account.' });
      return;
    }

    const totpValid = await verifyTotpCode(totpCode, user.mfaSecret);

    if (!totpValid) {
      writeAuditLog({
        actorId: user.id,
        action: 'AUTH_MFA_VERIFY_FAILED',
        resource: 'user',
        resourceId: user.id,
        ipAddress: ip,
        diff: { email: user.email, role: user.role },
      });
      res.status(401).json({ error: 'Invalid authenticator code. Please try again.' });
      return;
    }

    // Delete the challenge session
    await db.delete(sessions).where(eq(sessions.id, challenge.sessionId));

    // Create a full authenticated session with mfa:true flag
    const { token, hash } = generateSessionToken();
    const sessionId = randomUUID();
    const expiresAt = sessionExpiresAt(true); // admin TTL

    await db.insert(sessions).values({
      id: sessionId,
      userId: user.id,
      sessionTokenHash: hash,
      expiresAt,
      ipAddress: ip,
      userAgent: `mfa:true|${req.headers['user-agent']?.slice(0, 200) ?? ''}`,
    });

    clearMfaChallengeCookie(res);
    setSessionCookie(res, token, expiresAt.getTime() - Date.now());

    writeAuditLog({
      actorId: user.id,
      action: 'AUTH_MFA_VERIFY_SUCCESS',
      resource: 'user',
      resourceId: user.id,
      ipAddress: ip,
      diff: { email: user.email, role: user.role },
    });

    res.status(200).json({
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone ?? null,
        role: user.role,
        isVerified: user.isVerified,
        mfaEnabled: user.mfaEnabled,
      },
    });
  } catch (err) {
    console.error('auth.mfa.verify.error', {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({ error: 'MFA verification failed. Please try again.' });
  }
}
