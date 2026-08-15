/**
 * GET /api/shipping/zones
 *
 * Returns all active delivery zones for Ghana (GH) by default,
 * or for a specified country via ?country=XX query param.
 *
 * Used by the storefront checkout flow to display shipping options
 * before the customer selects a delivery zone.
 *
 * Public endpoint — no authentication required.
 */

import type { Request, Response } from 'express';
import { getActiveZones } from '../../../checkout/delivery.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  const countryCode = String(req.query['country'] ?? 'GH').toUpperCase().slice(0, 2);

  try {
    const zones = await getActiveZones(countryCode);

    res.json({
      countryCode,
      zones: zones.map((z) => ({
        id: z.id,
        zoneName: z.zoneName,
        baseFee: z.baseFee,
        estimatedDeliveryTime: z.estimatedDeliveryTime ?? null,
      })),
    });
  } catch (err) {
    console.error('api.shipping.zones.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to fetch delivery zones' });
  }
}
