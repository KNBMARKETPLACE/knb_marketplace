/**
 * GET /api/auth/me
 *
 * Returns the authenticated user's profile.
 * Requires a valid session cookie (authenticateUser middleware applied at router).
 *
 * NEVER returns: password_hash, mfa_secret, session tokens.
 * Returns: id, email, phone, role, is_verified, mfa_enabled.
 */

import type { Request, Response } from 'express';

export default function handler(req: Request, res: Response): void {
  // req.user is guaranteed by authenticateUser middleware
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const { id, email, phone, role, isVerified, mfaEnabled, mfaVerified } = req.user;

  res.status(200).json({
    user: {
      id,
      email,
      phone,
      role,
      isVerified,
      mfaEnabled,
      mfaVerified,
    },
  });
}
