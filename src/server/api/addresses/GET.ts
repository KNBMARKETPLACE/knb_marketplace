/**
 * GET /api/addresses
 *
 * Returns all saved delivery addresses for the authenticated user,
 * ordered with the default address first.
 *
 * Requires: authenticated session (any role)
 */

import type { Request, Response } from 'express';
import { db } from '../../db/client.js';
import { customerAddresses } from '../../db/schema.js';
import { eq, desc } from 'drizzle-orm';

export default async function handler(req: Request, res: Response): Promise<void> {
  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  try {
    const addresses = await db
      .select({
        id: customerAddresses.id,
        recipientName: customerAddresses.recipientName,
        phonePrimary: customerAddresses.phonePrimary,
        phoneSecondary: customerAddresses.phoneSecondary,
        region: customerAddresses.region,
        city: customerAddresses.city,
        digitalAddress: customerAddresses.digitalAddress,
        streetLandmarkDescription: customerAddresses.streetLandmarkDescription,
        countryCode: customerAddresses.countryCode,
        isDefault: customerAddresses.isDefault,
        createdAt: customerAddresses.createdAt,
        updatedAt: customerAddresses.updatedAt,
      })
      .from(customerAddresses)
      .where(eq(customerAddresses.userId, userId))
      .orderBy(desc(customerAddresses.isDefault), desc(customerAddresses.createdAt));

    res.json({ addresses });
  } catch (err) {
    console.error('api.addresses.get.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to fetch addresses' });
  }
}
