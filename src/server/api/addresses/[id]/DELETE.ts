/**
 * DELETE /api/addresses/:id
 *
 * Delete a delivery address. Ownership is enforced — users can only
 * delete their own addresses.
 *
 * Requires: authenticated session (any role)
 */

import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { customerAddresses } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';

export default async function handler(req: Request, res: Response): Promise<void> {
  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const id = String(req.params['id']);

  try {
    const existing = await db
      .select({ id: customerAddresses.id })
      .from(customerAddresses)
      .where(and(eq(customerAddresses.id, id), eq(customerAddresses.userId, userId)))
      .limit(1);

    if (!existing[0]) {
      res.status(404).json({ error: 'Address not found' });
      return;
    }

    await db
      .delete(customerAddresses)
      .where(and(eq(customerAddresses.id, id), eq(customerAddresses.userId, userId)));

    res.json({ ok: true });
  } catch (err) {
    console.error('api.addresses.delete.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to delete address' });
  }
}
