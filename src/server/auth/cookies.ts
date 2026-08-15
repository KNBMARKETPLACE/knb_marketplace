/**
 * KNB Marketplace — Auth Cookie Helpers
 *
 * Centralises all session cookie configuration.
 * httpOnly + Secure + SameSite=Strict per Phase 2 security spec.
 */

import type { Response } from 'express';

export const SESSION_COOKIE_NAME = 'knb_session';
export const MFA_CHALLENGE_COOKIE_NAME = 'knb_mfa_challenge';

const IS_PROD = process.env.NODE_ENV === 'production';

/**
 * Set the session cookie on the response.
 * @param token - Raw session token (NOT the hash)
 * @param maxAgeMs - Cookie lifetime in milliseconds
 */
export function setSessionCookie(res: Response, token: string, maxAgeMs: number): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: 'strict',
    maxAge: maxAgeMs,
    path: '/',
  });
}

/**
 * Set a short-lived MFA challenge cookie.
 * Carries the challenge token while the user completes TOTP verification.
 */
export function setMfaChallengeCookie(res: Response, token: string, maxAgeMs: number): void {
  res.cookie(MFA_CHALLENGE_COOKIE_NAME, token, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: 'strict',
    maxAge: maxAgeMs,
    path: '/api/auth/mfa',
  });
}

/** Clear the session cookie (logout) */
export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: 'strict',
    path: '/',
  });
}

/** Clear the MFA challenge cookie */
export function clearMfaChallengeCookie(res: Response): void {
  res.clearCookie(MFA_CHALLENGE_COOKIE_NAME, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: 'strict',
    path: '/api/auth/mfa',
  });
}
