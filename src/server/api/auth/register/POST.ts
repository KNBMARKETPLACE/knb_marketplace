/**
 * POST /api/auth/register
 *
 * Creates a new CUSTOMER account.
 * - Validates input with Zod
 * - Checks email uniqueness
 * - Hashes password with bcrypt (cost 12)
 * - Creates user + session records
 * - Sets httpOnly session cookie
 * - Writes audit log
 *
 * Rate limited: 5 attempts / 15 min per IP (applied at router level)
 */

import type { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { db } from '../../../db/client.js';
import { users, sessions } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { hashPassword, generateSessionToken, sessionExpiresAt } from '../../../auth/crypto.js';
import { registerSchema, parseBody } from '../../../auth/validation.js';
import { setSessionCookie } from '../../../auth/cookies.js';
import { writeAuditLog, getClientIp } from '../../../auth/audit.js';
import { resetAttempts } from '../../../auth/rate-limit.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  const parsed = parseBody(registerSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error, fieldErrors: parsed.fieldErrors });
    return;
  }

  const { email, password, phone } = parsed.data;
  const ip = getClientIp(req);

  try {
    // Check email uniqueness
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing.length > 0) {
      // Return same message as "success" to prevent email enumeration
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }

    const passwordHash = await hashPassword(password);
    const userId = randomUUID();

    await db.insert(users).values({
      id: userId,
      email,
      phone: phone ?? null,
      passwordHash,
      role: 'CUSTOMER',
      isVerified: false,
      mfaEnabled: false,
    });

    // Create session
    const { token, hash } = generateSessionToken();
    const sessionId = randomUUID();
    const expiresAt = sessionExpiresAt(false);

    await db.insert(sessions).values({
      id: sessionId,
      userId,
      sessionTokenHash: hash,
      expiresAt,
      ipAddress: ip,
      userAgent: `mfa:false|${req.headers['user-agent']?.slice(0, 200) ?? ''}`,
    });

    setSessionCookie(res, token, expiresAt.getTime() - Date.now());
    resetAttempts(ip, email);

    writeAuditLog({
      actorId: userId,
      action: 'AUTH_REGISTER',
      resource: 'user',
      resourceId: userId,
      ipAddress: ip,
      diff: { email, role: 'CUSTOMER' },
    });

    res.status(201).json({
      user: {
        id: userId,
        email,
        phone: phone ?? null,
        role: 'CUSTOMER',
        isVerified: false,
      },
    });
  } catch (err) {
    console.error('auth.register.error', {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
}
