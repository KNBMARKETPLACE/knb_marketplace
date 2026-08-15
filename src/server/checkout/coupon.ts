/**
 * KNB Marketplace — Coupon Validation & Discount Engine
 *
 * Validates coupon codes server-side at checkout. Rules enforced:
 *   - Code must exist and is_active = true
 *   - Current time must be within valid_from..valid_until window
 *   - Subtotal must meet min_order_amount (if set)
 *   - Global usage must be below max_uses (if set)
 *   - Per-user usage must be below max_uses_per_user (if set; requires userId)
 *
 * Discount calculation:
 *   - PERCENT: subtotal × (value / 100), rounded to 2 dp
 *   - FIXED:   min(value, subtotal) — discount cannot exceed subtotal
 *
 * All monetary values are strings (decimal) to avoid floating-point drift.
 * Internal arithmetic uses JavaScript number; final values are toFixed(2).
 */

import { db } from '../db/client.js';
import { coupons, couponUsage } from '../db/schema.js';
import { eq, and, count } from 'drizzle-orm';

export type CouponValidationResult =
  | { valid: true; couponId: string; code: string; discountAmount: string; description: string }
  | { valid: false; reason: string };

/**
 * Validate a coupon code and compute the discount amount.
 *
 * @param code        - Coupon code string (case-insensitive)
 * @param subtotal    - Order subtotal in GHS (before discount + shipping)
 * @param userId      - Authenticated user ID (null for guest)
 * @param now         - Injection point for deterministic testing
 */
export async function validateCoupon(
  code: string,
  subtotal: number,
  userId: string | null,
  now: Date = new Date()
): Promise<CouponValidationResult> {
  const normalised = code.trim().toUpperCase();

  // ── Fetch coupon ───────────────────────────────────────────────────────────
  const rows = await db
    .select()
    .from(coupons)
    .where(eq(coupons.code, normalised))
    .limit(1);

  const coupon = rows[0];

  if (!coupon) {
    return { valid: false, reason: 'Coupon code not found' };
  }

  if (!coupon.isActive) {
    return { valid: false, reason: 'This coupon is no longer active' };
  }

  // ── Date window ────────────────────────────────────────────────────────────
  if (now < coupon.validFrom) {
    return { valid: false, reason: 'This coupon is not yet valid' };
  }
  if (now > coupon.validUntil) {
    return { valid: false, reason: 'This coupon has expired' };
  }

  // ── Minimum spend ──────────────────────────────────────────────────────────
  if (coupon.minOrderAmount !== null) {
    const minAmount = parseFloat(coupon.minOrderAmount);
    if (subtotal < minAmount) {
      return {
        valid: false,
        reason: `Minimum order amount of GH₵${minAmount.toFixed(2)} required for this coupon`,
      };
    }
  }

  // ── Global usage cap ───────────────────────────────────────────────────────
  if (coupon.maxUses !== null && coupon.usesCount >= coupon.maxUses) {
    return { valid: false, reason: 'This coupon has reached its usage limit' };
  }

  // ── Per-user usage cap ─────────────────────────────────────────────────────
  // The schema does not have max_uses_per_user column — enforce 1 use per user
  // by checking coupon_usage for this user+coupon combination.
  if (userId) {
    const usageRows = await db
      .select({ cnt: count() })
      .from(couponUsage)
      .where(and(eq(couponUsage.couponId, coupon.id), eq(couponUsage.userId, userId)));

    const userUseCount = usageRows[0]?.cnt ?? 0;
    if (userUseCount > 0) {
      return { valid: false, reason: 'You have already used this coupon' };
    }
  }

  // ── Compute discount ───────────────────────────────────────────────────────
  const couponValue = parseFloat(coupon.value);
  let discountAmount: number;

  if (coupon.type === 'PERCENT') {
    discountAmount = Math.round((subtotal * couponValue) / 100 * 100) / 100;
  } else {
    // FIXED — cannot exceed subtotal
    discountAmount = Math.min(couponValue, subtotal);
  }

  const description =
    coupon.type === 'PERCENT'
      ? `${couponValue}% off`
      : `GH₵${couponValue.toFixed(2)} off`;

  return {
    valid: true,
    couponId: coupon.id,
    code: coupon.code,
    discountAmount: discountAmount.toFixed(2),
    description,
  };
}
