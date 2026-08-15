/**
 * POST /api/auth/forgot-password
 *
 * Initiates a password reset flow.
 * Creates a single-use, 15-minute token in auth_tokens.
 *
 * IMPORTANT: Always returns 200 regardless of whether the email exists.
 * This prevents email enumeration — the client always sees the same message.
 *
 * In production: send the token via email (email skill integration point).
 * In development: token is returned in the response body for testing.
 */

import type { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { db } from '../../../db/client.js';
import { users, authTokens } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { generateAuthToken, PASSWORD_RESET_TTL_MS } from '../../../auth/crypto.js';
import { forgotPasswordSchema, parseBody } from '../../../auth/validation.js';
import { writeAuditLog, getClientIp } from '../../../auth/audit.js';

const IS_DEV = process.env.NODE_ENV !== 'production';

export default async function handler(req: Request, res: Response): Promise<void> {
  const parsed = parseBody(forgotPasswordSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error, fieldErrors: parsed.fieldErrors });
    return;
  }

  const { email } = parsed.data;
  const ip = getClientIp(req);

  // Always return the same response — no email enumeration
  const successResponse = {
    message: 'If an account with that email exists, a password reset link has been sent.',
  };

  try {
    const userRows = await db
      .select({ id: users.id, email: users.email, isActive: users.isActive })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (userRows.length === 0 || !userRows[0].isActive) {
      // Deliberate: same response as success
      res.status(200).json(successResponse);
      return;
    }

    const user = userRows[0];
    const { token, hash } = generateAuthToken();
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);

    await db.insert(authTokens).values({
      id: randomUUID(),
      userId: user.id,
      tokenHash: hash,
      type: 'PASSWORD_RESET',
      expiresAt,
    });

    writeAuditLog({
      actorId: user.id,
      action: 'AUTH_PASSWORD_RESET_REQUESTED',
      resource: 'user',
      resourceId: user.id,
      ipAddress: ip,
      diff: { email },
    });

    // TODO: Send email via email skill when configured
    // await sendPasswordResetEmail(user.email, token);

    if (IS_DEV) {
      // Development only — return token for testing
      // NEVER do this in production
      console.log(`[DEV] Password reset token for ${email}: ${token}`);
      res.status(200).json({
        ...successResponse,
        _dev_token: token, // stripped in production build
      });
      return;
    }

    res.status(200).json(successResponse);
  } catch (err) {
    console.error('auth.forgot-password.error', {
      error: err instanceof Error ? err.message : String(err),
    });
    // Still return 200 — don't leak error state
    res.status(200).json(successResponse);
  }
}
