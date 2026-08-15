/**
 * POST /api/checkout/calculate
 *
 * Server-authoritative checkout total calculation.
 *
 * The client NEVER submits prices. This endpoint:
 *   1. Validates the request payload
 *   2. Fetches live prices from the database for each product
 *   3. Resolves the delivery zone fee
 *   4. Validates and applies the coupon (if provided)
 *   5. Returns an authoritative breakdown
 *
 * Public endpoint — works for both authenticated users and guests.
 * Coupon per-user limits require authentication (userId from session).
 */

import type { Request, Response } from 'express';
import { calculateSchema, calculateOrder } from '../../../checkout/calculator.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  const parsed = calculateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Validation failed',
      details: parsed.error.flatten(),
    });
    return;
  }

  const userId = req.user?.id ?? null;

  try {
    const outcome = await calculateOrder(parsed.data, userId);

    if (!outcome.ok) {
      const statusMap: Record<string, number> = {
        PRODUCT_NOT_FOUND: 404,
        PRODUCT_UNAVAILABLE: 422,
        ZONE_NOT_FOUND: 422,
        COUPON_INVALID: 422,
        VALIDATION_ERROR: 400,
      };
      const status = statusMap[outcome.code] ?? 422;
      res.status(status).json({ error: outcome.error, code: outcome.code });
      return;
    }

    res.json(outcome.result);
  } catch (err) {
    console.error('api.checkout.calculate.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to calculate order total' });
  }
}
