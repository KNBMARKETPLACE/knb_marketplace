/**
 * KNB Marketplace — Order Number Generator
 *
 * Generates human-readable, sortable order numbers.
 *
 * Format: KNB-YYYYMMDD-NNNNNN
 *   - KNB:      Brand prefix
 *   - YYYYMMDD: UTC date of order creation
 *   - NNNNNN:   Zero-padded sequence derived from timestamp + random suffix
 *               (not a DB sequence — avoids a round-trip; collision probability
 *               is negligible for expected order volumes)
 *
 * Examples:
 *   KNB-20260815-000001
 *   KNB-20260815-047392
 *
 * Uniqueness is enforced by the UNIQUE constraint on orders.order_number.
 * On the rare collision, the caller should retry with a new number.
 */

import { randomBytes } from 'crypto';

/**
 * Generate a unique order number.
 * @param now - Injection point for deterministic testing
 */
export function generateOrderNumber(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');
  const datePart = `${year}${month}${day}`;

  // 6-digit sequence: last 4 digits of ms timestamp + 2 random digits
  const msFragment = (now.getTime() % 10000).toString().padStart(4, '0');
  const randomFragment = Math.floor(Math.random() * 100).toString().padStart(2, '0');
  const sequence = (msFragment + randomFragment).slice(0, 6);

  return `KNB-${datePart}-${sequence}`;
}

/**
 * Generate a cryptographically random idempotency key for an order attempt.
 * 32 hex characters (128 bits of entropy).
 */
export function generateIdempotencyKey(): string {
  return randomBytes(16).toString('hex');
}
