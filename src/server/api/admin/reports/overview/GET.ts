/**
 * GET /api/admin/reports/overview
 *
 * Summary dashboard metrics:
 *   - Total revenue (GHS, confirmed/delivered orders only)
 *   - Total orders (all statuses)
 *   - Pending orders (AWAITING_PAYMENT + CONFIRMED + PROCESSING)
 *   - Fulfillment review count
 *   - Low stock items count (cached_inventory quantity 1–5)
 *
 * Roles: OWNER, ORDER_MANAGER, INVENTORY_VIEWER
 */

import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { orders, cachedInventory } from '../../../../db/schema.js';
import { and, eq, gte, inArray, lte, sql } from 'drizzle-orm';

export default async function handler(_req: Request, res: Response): Promise<void> {
  try {
    const [
      revenueResult,
      totalOrdersResult,
      pendingResult,
      fulfillmentReviewResult,
      lowStockResult,
    ] = await Promise.all([
      // Revenue: sum of totalAmount for CONFIRMED, PROCESSING, SHIPPED, DELIVERED
      db
        .select({ total: sql<string>`COALESCE(SUM(total_amount), 0)` })
        .from(orders)
        .where(
          inArray(orders.status, ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'])
        ),

      // Total orders (all statuses)
      db
        .select({ count: sql<number>`COUNT(*)` })
        .from(orders),

      // Pending: AWAITING_PAYMENT + CONFIRMED + PROCESSING
      db
        .select({ count: sql<number>`COUNT(*)` })
        .from(orders)
        .where(inArray(orders.status, ['AWAITING_PAYMENT', 'CONFIRMED', 'PROCESSING'])),

      // Fulfillment review
      db
        .select({ count: sql<number>`COUNT(*)` })
        .from(orders)
        .where(eq(orders.status, 'FULFILLMENT_REVIEW')),

      // Low stock: cached_inventory quantity between 1 and 5
      db
        .select({ count: sql<number>`COUNT(*)` })
        .from(cachedInventory)
        .where(
          and(
            gte(cachedInventory.cachedQuantity, 1),
            lte(cachedInventory.cachedQuantity, 5)
          )
        ),
    ]);

    res.json({
      totalRevenue: parseFloat(revenueResult[0]?.total ?? '0'),
      totalOrders: Number(totalOrdersResult[0]?.count ?? 0),
      pendingOrders: Number(pendingResult[0]?.count ?? 0),
      fulfillmentReviewOrders: Number(fulfillmentReviewResult[0]?.count ?? 0),
      lowStockItems: Number(lowStockResult[0]?.count ?? 0),
    });
  } catch (err) {
    console.error('admin.reports.overview.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to fetch overview metrics' });
  }
}
