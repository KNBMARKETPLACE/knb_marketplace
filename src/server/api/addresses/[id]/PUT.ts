/**
 * PUT /api/addresses/:id
 *
 * Update an existing delivery address. Ownership is enforced — users
 * can only update their own addresses.
 *
 * Requires: authenticated session (any role)
 */

import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { customerAddresses } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { validateAddress } from '../../../checkout/address.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const id = String(req.params['id']);

  const parsed = validateAddress(req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error, fieldErrors: parsed.fieldErrors });
    return;
  }

  const data = parsed.data;

  try {
    // Verify ownership
    const existing = await db
      .select({ id: customerAddresses.id })
      .from(customerAddresses)
      .where(and(eq(customerAddresses.id, id), eq(customerAddresses.userId, userId)))
      .limit(1);

    if (!existing[0]) {
      res.status(404).json({ error: 'Address not found' });
      return;
    }

    // If setting as default, demote all other addresses for this user
    if (data.isDefault) {
      await db
        .update(customerAddresses)
        .set({ isDefault: false })
        .where(eq(customerAddresses.userId, userId));
    }

    await db
      .update(customerAddresses)
      .set({
        recipientName: data.recipientName,
        phonePrimary: data.phonePrimary,
        phoneSecondary: data.phoneSecondary ?? null,
        region: data.region,
        city: data.city,
        digitalAddress: 'digitalAddress' in data ? (data.digitalAddress ?? null) : null,
        streetLandmarkDescription: data.streetLandmarkDescription,
        countryCode: data.countryCode,
        isDefault: data.isDefault ?? false,
      })
      .where(eq(customerAddresses.id, id));

    res.json({ ok: true });
  } catch (err) {
    console.error('api.addresses.put.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to update address' });
  }
}
