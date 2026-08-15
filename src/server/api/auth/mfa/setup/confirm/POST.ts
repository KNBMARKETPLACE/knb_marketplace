/**
 * POST /api/auth/mfa/setup/confirm
 *
 * Confirms MFA setup by verifying the first TOTP code.
 * On success: saves mfa_secret and sets mfa_enabled = true.
 *
 * Body: { secret: string, totpCode: string }
 * Requires: authenticated session
 */

import type { Request, Response } from 'express';
import { db } from '../../../../../db/client.js';
import { users } from '../../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { verifyTotpCode } from '../../../../../auth/crypto.js';
import { mfaSetupConfirmSchema, parseBody } from '../../../../../auth/validation.js';
import { writeAuditLog, getClientIp } from '../../../../../auth/audit.js';
import { z } from 'zod';

const confirmSchema = mfaSetupConfirmSchema.extend({
  secret: z.string().min(16, 'Invalid TOTP secret'),
});

export default async function handler(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const parsed = parseBody(confirmSchema, req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error, fieldErrors: parsed.fieldErrors });
    return;
  }

  const { secret, totpCode } = parsed.data;
  const ip = getClientIp(req);

  const isValid = await verifyTotpCode(totpCode, secret);
  if (!isValid) {
    res.status(400).json({ error: 'Invalid authenticator code. Please try again.' });
    return;
  }

  try {
    await db
      .update(users)
      .set({
        mfaSecret: secret, // TODO: encrypt at rest before production
        mfaEnabled: true,
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.user.id));

    writeAuditLog({
      actorId: req.user.id,
      action: 'AUTH_MFA_ENABLED',
      resource: 'user',
      resourceId: req.user.id,
      ipAddress: ip,
      diff: { email: req.user.email, role: req.user.role },
    });

    res.status(200).json({ message: 'MFA enabled successfully.' });
  } catch (err) {
    console.error('auth.mfa.setup.confirm.error', {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({ error: 'MFA setup failed. Please try again.' });
  }
}
