/**
 * POST /api/addresses
 *
 * Add a new validated delivery address for the authenticated user.
 * If is_default = true, all other addresses for this user are demoted.
 *
 * Requires: authenticated session (any role)
 */

import type { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { db } from '../../db/client.js';
import { customerAddresses } from '../../db/schema.js';
import { eq } from 'drizzle-orm';
import { validateAddress } from '../../checkout/address.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const parsed = validateAddress(req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error, fieldErrors: parsed.fieldErrors });
    return;
  }

  const data = parsed.data;

  try {
    // If setting as default, demote all existing defaults for this user
    if (data.isDefault) {
      await db
        .update(customerAddresses)
        .set({ isDefault: false })
        .where(eq(customerAddresses.userId, userId));
    }

    const id = randomUUID();
    await db.insert(customerAddresses).values({
      id,
      userId,
      recipientName: data.recipientName,
      phonePrimary: data.phonePrimary,
      phoneSecondary: data.phoneSecondary ?? null,
      region: data.region,
      city: data.city,
      digitalAddress: 'digitalAddress' in data ? (data.digitalAddress ?? null) : null,
      streetLandmarkDescription: data.streetLandmarkDescription,
      countryCode: data.countryCode,
      isDefault: data.isDefault ?? false,
    });

    res.status(201).json({ ok: true, addressId: id });
  } catch (err) {
    console.error('api.addresses.post.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to save address' });
  }
}
