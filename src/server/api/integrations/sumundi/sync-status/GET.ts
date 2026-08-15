/**
 * GET /api/integrations/sumundi/sync-status
 *
 * Returns the last successful sync timestamp and total SKU count from
 * sync_attempts so the admin inventory UI can display live status without
 * querying the full product table.
 *
 * Authentication: OWNER | ORDER_MANAGER | INVENTORY_VIEWER
 */

import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { syncAttempts, cachedInventory } from '../../../../db/schema.js';
import { eq, desc, count } from 'drizzle-orm';

export default async function handler(_req: Request, res: Response): Promise<void> {
  try {
    // Most recent successful inbound sync attempt
    const lastSuccess = await db
      .select({ createdAt: syncAttempts.createdAt })
      .from(syncAttempts)
      .where(eq(syncAttempts.status, 'SUCCESS'))
      .orderBy(desc(syncAttempts.createdAt))
      .limit(1);

    // Most recent failed inbound sync attempt
    const lastFailure = await db
      .select({ createdAt: syncAttempts.createdAt, error: syncAttempts.error })
      .from(syncAttempts)
      .where(eq(syncAttempts.status, 'FAILED'))
      .orderBy(desc(syncAttempts.createdAt))
      .limit(1);

    // Total distinct SKUs tracked in cached_inventory
    const [skuCountRow] = await db
      .select({ total: count() })
      .from(cachedInventory);

    res.json({
      lastSyncedAt: lastSuccess[0]?.createdAt ?? null,
      lastErrorAt:  lastFailure[0]?.createdAt ?? null,
      lastError:    lastFailure[0]?.error ?? null,
      totalSyncedSkus: skuCountRow?.total ?? 0,
    });
  } catch (err) {
    console.error('sync-status error', err);
    res.status(500).json({ error: 'Failed to fetch sync status' });
  }
}
