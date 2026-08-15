/**
 * KNB Marketplace — Auth & RBAC Middleware
 *
 * Three reusable Express middleware functions:
 *
 *   authenticateUser  — resolves session cookie → attaches req.user
 *   requireRole       — enforces role-based access control
 *   requireMFA        — enforces completed MFA for admin routes
 *
 * All checks are server-side. Frontend role state is never trusted.
 * A missing or invalid session always returns 401 (not 403) to avoid
 * leaking whether a resource exists.
 */

import type { Request, Response, NextFunction } from 'express';
import { db } from '../db/client.js';
import { users, sessions } from '../db/schema.js';
import { eq, and, gt } from 'drizzle-orm';
import { hashToken } from './crypto.js';
import { SESSION_COOKIE_NAME } from './cookies.js';

// ── Type augmentation ─────────────────────────────────────────────────────────

export type UserRole =
  | 'OWNER'
  | 'ORDER_MANAGER'
  | 'MARKETING_MANAGER'
  | 'CUSTOMER_SUPPORT'
  | 'INVENTORY_VIEWER'
  | 'CUSTOMER';

export interface AuthUser {
  id: string;
  email: string;
  phone: string | null;
  role: UserRole;
  isVerified: boolean;
  mfaEnabled: boolean;
  /** True when the session was established after successful MFA verification */
  mfaVerified: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      sessionId?: string;
    }
  }
}

// ── Admin roles ───────────────────────────────────────────────────────────────

export const ADMIN_ROLES: UserRole[] = [
  'OWNER',
  'ORDER_MANAGER',
  'MARKETING_MANAGER',
  'CUSTOMER_SUPPORT',
  'INVENTORY_VIEWER',
];

export const PRIVILEGED_ROLES: UserRole[] = ['OWNER', 'ORDER_MANAGER', 'MARKETING_MANAGER'];

// ── authenticateUser ──────────────────────────────────────────────────────────

/**
 * Resolves the session cookie, validates the session in the database,
 * and attaches the user to req.user.
 *
 * Returns 401 if:
 *   - No session cookie present
 *   - Session not found in database
 *   - Session has expired
 *   - User account is inactive/suspended
 *
 * Does NOT enforce role or MFA — use requireRole / requireMFA for that.
 */
export async function authenticateUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = req.cookies?.[SESSION_COOKIE_NAME];

  if (!token || typeof token !== 'string') {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  try {
    const tokenHash = hashToken(token);
    const now = new Date();

    // Join sessions → users in a single query
    const rows = await db
      .select({
        sessionId: sessions.id,
        mfaVerified: sessions.userAgent, // repurposed field — see note below
        userId: users.id,
        email: users.email,
        phone: users.phone,
        role: users.role,
        isVerified: users.isVerified,
        mfaEnabled: users.mfaEnabled,
        isActive: users.isActive,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(
        and(
          eq(sessions.sessionTokenHash, tokenHash),
          gt(sessions.expiresAt, now)
        )
      )
      .limit(1);

    if (rows.length === 0) {
      res.status(401).json({ error: 'Session expired or invalid' });
      return;
    }

    const row = rows[0];

    if (!row.isActive) {
      res.status(401).json({ error: 'Account suspended' });
      return;
    }

    // mfa_verified is stored as a JSON flag in the userAgent column
    // (we use a dedicated approach — see sessions table ipAddress field)
    // Actually we store mfa_verified as a prefix in userAgent: "mfa:true|..."
    const mfaVerified = typeof row.mfaVerified === 'string'
      ? row.mfaVerified.startsWith('mfa:true')
      : false;

    req.user = {
      id: row.userId,
      email: row.email,
      phone: row.phone ?? null,
      role: row.role as UserRole,
      isVerified: Boolean(row.isVerified),
      mfaEnabled: Boolean(row.mfaEnabled),
      mfaVerified,
    };
    req.sessionId = row.sessionId;

    next();
  } catch (err) {
    console.error('auth.middleware.error', {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({ error: 'Internal server error' });
  }
}

/**
 * Optional authentication — attaches req.user if a valid session exists,
 * but does not reject unauthenticated requests. Use for routes that behave
 * differently for logged-in vs guest users (e.g. cart, product pages).
 */
export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  if (!token || typeof token !== 'string') {
    next();
    return;
  }

  try {
    const tokenHash = hashToken(token);
    const now = new Date();

    const rows = await db
      .select({
        sessionId: sessions.id,
        userAgent: sessions.userAgent,
        userId: users.id,
        email: users.email,
        phone: users.phone,
        role: users.role,
        isVerified: users.isVerified,
        mfaEnabled: users.mfaEnabled,
        isActive: users.isActive,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(
        and(
          eq(sessions.sessionTokenHash, tokenHash),
          gt(sessions.expiresAt, now)
        )
      )
      .limit(1);

    if (rows.length > 0 && rows[0].isActive) {
      const row = rows[0];
      const mfaVerified = typeof row.userAgent === 'string'
        ? row.userAgent.startsWith('mfa:true')
        : false;

      req.user = {
        id: row.userId,
        email: row.email,
        phone: row.phone ?? null,
        role: row.role as UserRole,
        isVerified: Boolean(row.isVerified),
        mfaEnabled: Boolean(row.mfaEnabled),
        mfaVerified,
      };
      req.sessionId = row.sessionId;
    }
  } catch {
    // Silent — optional auth never blocks the request
  }

  next();
}

// ── requireRole ───────────────────────────────────────────────────────────────

/**
 * Enforce that the authenticated user has one of the allowed roles.
 * Must be used AFTER authenticateUser in the middleware chain.
 *
 * Returns 403 Forbidden (not 401) — the user is authenticated but not
 * authorised. This distinction matters for client-side redirect logic.
 */
export function requireRole(allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: 'Insufficient permissions' });
      return;
    }

    next();
  };
}

// ── requireMFA ────────────────────────────────────────────────────────────────

/**
 * Enforce that the authenticated user has completed MFA verification
 * in this session. Use on all admin routes.
 *
 * For OWNER accounts, MFA is mandatory — this middleware will reject
 * even if mfa_enabled is false (OWNER must set up MFA before accessing admin).
 *
 * For other privileged roles, MFA is enforced only if mfa_enabled is true.
 */
export function requireMFA(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const { role, mfaEnabled, mfaVerified } = req.user;

  // OWNER always requires MFA — no exceptions
  if (role === 'OWNER') {
    if (!mfaEnabled) {
      res.status(403).json({
        error: 'MFA setup required',
        message: 'OWNER accounts must configure MFA before accessing admin features.',
        code: 'MFA_SETUP_REQUIRED',
      });
      return;
    }
    if (!mfaVerified) {
      res.status(403).json({
        error: 'MFA verification required',
        message: 'Complete MFA verification to access this resource.',
        code: 'MFA_REQUIRED',
      });
      return;
    }
  }

  // Other privileged roles: enforce MFA only if enabled
  if (PRIVILEGED_ROLES.includes(role) && mfaEnabled && !mfaVerified) {
    res.status(403).json({
      error: 'MFA verification required',
      message: 'Complete MFA verification to access this resource.',
      code: 'MFA_REQUIRED',
    });
    return;
  }

  next();
}
