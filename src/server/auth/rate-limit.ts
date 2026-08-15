/**
 * KNB Marketplace — Auth Rate Limiting
 *
 * In-memory rate limiter for auth endpoints.
 * Tracks failed attempts per IP and per email independently.
 *
 * Limits (per Phase 4 spec):
 *   - 5 failed attempts per 15-minute window per IP
 *   - 5 failed attempts per 15-minute window per email
 *
 * On breach: returns 429 with Retry-After header.
 * Successful auth resets the counter for that key.
 *
 * NOTE: This is an in-process store. In a multi-instance deployment,
 * replace with a Redis-backed store. For the current single-instance
 * platform deployment, in-memory is correct and sufficient.
 */

import type { Request, Response, NextFunction } from 'express';

interface RateLimitEntry {
  count: number;
  windowStart: number;
}

const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ATTEMPTS = 5;

// Separate stores for IP-based and email-based tracking
const ipStore = new Map<string, RateLimitEntry>();
const emailStore = new Map<string, RateLimitEntry>();

/** Purge expired entries to prevent unbounded memory growth */
function purgeExpired(store: Map<string, RateLimitEntry>): void {
  const now = Date.now();
  for (const [key, entry] of store) {
    if (now - entry.windowStart > WINDOW_MS) {
      store.delete(key);
    }
  }
}

// Purge every 5 minutes
setInterval(() => {
  purgeExpired(ipStore);
  purgeExpired(emailStore);
}, 5 * 60 * 1000).unref();

function getEntry(store: Map<string, RateLimitEntry>, key: string): RateLimitEntry {
  const now = Date.now();
  const existing = store.get(key);
  if (!existing || now - existing.windowStart > WINDOW_MS) {
    const entry: RateLimitEntry = { count: 0, windowStart: now };
    store.set(key, entry);
    return entry;
  }
  return existing;
}

/** Record a failed attempt for an IP and optional email. Returns true if now rate-limited. */
export function recordFailedAttempt(ip: string, email?: string): boolean {
  const ipEntry = getEntry(ipStore, ip);
  ipEntry.count += 1;

  if (email) {
    const emailEntry = getEntry(emailStore, email.toLowerCase());
    emailEntry.count += 1;
  }

  return ipEntry.count > MAX_ATTEMPTS || (email ? (emailStore.get(email.toLowerCase())?.count ?? 0) > MAX_ATTEMPTS : false);
}

/** Reset counters after a successful auth (prevents lockout after password change) */
export function resetAttempts(ip: string, email?: string): void {
  ipStore.delete(ip);
  if (email) emailStore.delete(email.toLowerCase());
}

/** Check if currently rate-limited without incrementing */
export function isRateLimited(ip: string, email?: string): boolean {
  const ipEntry = ipStore.get(ip);
  if (ipEntry && Date.now() - ipEntry.windowStart <= WINDOW_MS && ipEntry.count >= MAX_ATTEMPTS) {
    return true;
  }
  if (email) {
    const emailEntry = emailStore.get(email.toLowerCase());
    if (emailEntry && Date.now() - emailEntry.windowStart <= WINDOW_MS && emailEntry.count >= MAX_ATTEMPTS) {
      return true;
    }
  }
  return false;
}

/** Seconds remaining in the current window */
function retryAfterSeconds(ip: string): number {
  const entry = ipStore.get(ip);
  if (!entry) return 0;
  const elapsed = Date.now() - entry.windowStart;
  return Math.ceil((WINDOW_MS - elapsed) / 1000);
}

/**
 * Express middleware factory for auth endpoint rate limiting.
 * Reads email from req.body.email if present.
 * Returns 429 with Retry-After header when limit is exceeded.
 */
export function authRateLimit() {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = (req.ip ?? req.socket.remoteAddress ?? 'unknown').replace(/^::ffff:/, '');
    const email = typeof req.body?.email === 'string' ? req.body.email.toLowerCase() : undefined;

    if (isRateLimited(ip, email)) {
      const retryAfter = retryAfterSeconds(ip);
      res.set('Retry-After', String(retryAfter));
      res.status(429).json({
        error: 'Too many attempts',
        message: `Too many failed attempts. Please try again in ${Math.ceil(retryAfter / 60)} minute(s).`,
        retryAfterSeconds: retryAfter,
      });
      return;
    }

    next();
  };
}
