/**
 * POST /api/auth/mfa/setup
 *
 * Initiates MFA setup for the authenticated user.
 * Generates a TOTP secret and returns a provisioning URI for QR code display.
 * The secret is NOT saved until the user confirms with a valid TOTP code.
 *
 * Requires: authenticated session (authenticateUser middleware)
 */

import type { Request, Response } from 'express';
import { generateTotpSecret, generateTotpUri } from '../../../../auth/crypto.js';

export default function handler(req: Request, res: Response): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const secret = generateTotpSecret();
  const uri = generateTotpUri(secret, req.user.email);

  // Return secret and URI — user scans QR code, then confirms with a TOTP code
  // Secret is NOT persisted until /api/auth/mfa/setup/confirm is called
  res.status(200).json({
    secret,
    uri,
    instructions: 'Scan the QR code with your authenticator app, then confirm with a 6-digit code.',
  });
}
