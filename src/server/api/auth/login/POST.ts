/**
 * POST /api/auth/login
 *
 * Authenticates a user with email + password.
 *
 * Flow:
 *   1. Validate input
 *   2. Look up user by email
 *   3. Verify password hash
 *   4. If MFA-enabled privileged account → return MFA challenge (no full session yet)
 *   5. Otherwise → create session, set cookie, return user profile
 *
 * Rate limited: 5 attempts / 15 min per IP + email (applied at router level)
 */

import type { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { db } from '../../../db/client.js';
import { users, sessions } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import {
  verifyPassword,
  generateSessionToken,
  generateAuthToken,
  sessionExpiresAt,
  MFA_CHALLENGE_TTL_MS,
} from '../../../auth/crypto.js';
import { loginSchema, parseBody } from '../../../auth/validation.js';
import { setSessionCookie, setMfaChallengeCookie } from '../../../auth/cookies.js';
import { writeAuditLog, getClientIp } from '../../../auth/audit.js';
import { recordFailedAttempt, resetAttempts } from '../../../auth/rate-limit.js';
import { PRIVILEGED_ROLES } from '../../../auth/middleware.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  const parsed = parseBody(loginSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error, fieldErrors: parsed.fieldErrors });
    return;
  }

  const { email, password } = parsed.data;
  const ip = getClientIp(req);

  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    // Constant-time path: always attempt hash verification even if user not found
    // to prevent timing-based email enumeration
    const user = rows[0] ?? null;
    const dummyHash = '$2a$12$dummyhashfortimingnormalization000000000000000000000000';
    const passwordValid = user
      ? await verifyPassword(password, user.passwordHash ?? dummyHash)
      : await verifyPassword(password, dummyHash).then(() => false);

    if (!user || !passwordValid) {
      const nowRateLimited = recordFailedAttempt(ip, email);

      if (nowRateLimited) {
        writeAuditLog({
          actorId: null,
          action: 'AUTH_LOGIN_FAILED_THRESHOLD',
          resource: 'user',
          resourceId: null,
          ipAddress: ip,
          diff: { email },
        });
      } else {
        writeAuditLog({
          actorId: null,
          action: 'AUTH_LOGIN_FAILED',
          resource: 'user',
          resourceId: null,
          ipAddress: ip,
          diff: { email },
        });
      }

      // Same message for "user not found" and "wrong password" — no enumeration
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    if (!user.isActive) {
      res.status(401).json({ error: 'Account suspended. Please contact support.' });
      return;
    }

    resetAttempts(ip, email);

    const isPrivileged = PRIVILEGED_ROLES.includes(user.role as typeof PRIVILEGED_ROLES[number]);
    const requiresMfaChallenge = isPrivileged && user.mfaEnabled;

    if (requiresMfaChallenge) {
      // Return a short-lived MFA challenge token — full session not created yet
      const { token: challengeToken } = generateAuthToken();

      // Store challenge token temporarily in a short-lived cookie
      setMfaChallengeCookie(res, challengeToken, MFA_CHALLENGE_TTL_MS);

      // Store the challenge in a temporary session record with a flag
      const challengeSessionId = randomUUID();
      const challengeExpiry = new Date(Date.now() + MFA_CHALLENGE_TTL_MS);

      await db.insert(sessions).values({
        id: challengeSessionId,
        userId: user.id,
        sessionTokenHash: require('crypto').createHash('sha256').update(challengeToken).digest('hex'),
        expiresAt: challengeExpiry,
        ipAddress: ip,
        userAgent: `mfa:challenge|${req.headers['user-agent']?.slice(0, 200) ?? ''}`,
      });

      writeAuditLog({
        actorId: user.id,
        action: 'ADMIN_LOGIN_FAILED', // MFA not yet completed
        resource: 'user',
        resourceId: user.id,
        ipAddress: ip,
        diff: { email, role: user.role, mfaChallengeIssued: true },
      });

      res.status(200).json({
        mfaRequired: true,
        message: 'MFA verification required. Enter your authenticator code.',
      });
      return;
    }

    // No MFA required — create full session
    const isAdmin = isPrivileged;
    const { token, hash } = generateSessionToken();
    const sessionId = randomUUID();
    const expiresAt = sessionExpiresAt(isAdmin);

    await db.insert(sessions).values({
      id: sessionId,
      userId: user.id,
      sessionTokenHash: hash,
      expiresAt,
      ipAddress: ip,
      userAgent: `mfa:false|${req.headers['user-agent']?.slice(0, 200) ?? ''}`,
    });

    setSessionCookie(res, token, expiresAt.getTime() - Date.now());

    writeAuditLog({
      actorId: user.id,
      action: isAdmin ? 'ADMIN_LOGIN_SUCCESS' : 'AUTH_LOGIN_SUCCESS',
      resource: 'user',
      resourceId: user.id,
      ipAddress: ip,
      diff: { email, role: user.role },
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
    console.error('auth.login.error', {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
}
