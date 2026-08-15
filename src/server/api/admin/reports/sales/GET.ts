/**
 * GET /api/admin/reports/sales
 *
 * Time-series sales data with top SKUs and delivery zone distribution.
 *
 * Query params:
 *   granularity  'daily' | 'weekly' | 'monthly' (default 'daily')
 *   dateFrom     ISO date (default: 30 days ago)
 *   dateTo       ISO date (default: today)
 *
 * Roles: OWNER, ORDER_MANAGER
 */

import type { Request, Response } from 'express';
import { z } from 'zod';
import { db } from '../../../../db/client.js';
import { orders, orderItems } from '../../../../db/schema.js';
import { and, desc, gte, inArray, lte, sql } from 'drizzle-orm';

const querySchema = z.object({
  granularity: z.enum(['daily', 'weekly', 'monthly']).default('daily'),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
});

const REVENUE_STATUSES = ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'] as const;

export default async function handler(req: Request, res: Response): Promise<void> {
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid query parameters', details: parsed.error.flatten() });
    return;
  }

  const { granularity, dateFrom, dateTo } = parsed.data;

  const now = new Date();
  const defaultFrom = new Date(now);
  defaultFrom.setDate(defaultFrom.getDate() - 30);

  const from = dateFrom ? new Date(dateFrom) : defaultFrom;
  const to = dateTo ? new Date(dateTo) : now;
  to.setHours(23, 59, 59, 999);

  try {
    // Date format string for MySQL grouping
    const dateFormat =
      granularity === 'monthly'
        ? '%Y-%m'
        : granularity === 'weekly'
        ? '%Y-%u'
        : '%Y-%m-%d';

    const [timeSeries, topSkus] = await Promise.all([
      // Time-series: orders + revenue per period
      db
        .select({
          period: sql<string>`DATE_FORMAT(created_at, ${dateFormat})`,
          orderCount: sql<number>`COUNT(*)`,
          revenue: sql<string>`COALESCE(SUM(total_amount), 0)`,
        })
        .from(orders)
        .where(
          and(
            inArray(orders.status, [...REVENUE_STATUSES]),
            gte(orders.createdAt, from),
            lte(orders.createdAt, to)
          )
        )
        .groupBy(sql`DATE_FORMAT(created_at, ${dateFormat})`)
        .orderBy(sql`DATE_FORMAT(created_at, ${dateFormat})`),

      // Top 10 SKUs by revenue in the period
      db
        .select({
          sku: orderItems.sku,
          titleSnapshot: orderItems.titleSnapshot,
          totalQuantity: sql<number>`SUM(quantity)`,
          totalRevenue: sql<string>`SUM(total_price)`,
        })
        .from(orderItems)
        .innerJoin(orders, sql`${orderItems.orderId} = ${orders.id}`)
        .where(
          and(
            inArray(orders.status, [...REVENUE_STATUSES]),
            gte(orders.createdAt, from),
            lte(orders.createdAt, to)
          )
        )
        .groupBy(orderItems.sku, orderItems.titleSnapshot)
        .orderBy(desc(sql`SUM(total_price)`))
        .limit(10),
    ]);

    res.json({
      granularity,
      dateFrom: from.toISOString().split('T')[0],
      dateTo: to.toISOString().split('T')[0],
      timeSeries: timeSeries.map((row) => ({
        period: row.period,
        orderCount: Number(row.orderCount),
        revenue: parseFloat(row.revenue),
      })),
      topSkus: topSkus.map((row) => ({
        sku: row.sku,
        title: row.titleSnapshot,
        totalQuantity: Number(row.totalQuantity),
        totalRevenue: parseFloat(row.totalRevenue),
      })),
    });
  } catch (err) {
    console.error('admin.reports.sales.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to fetch sales report' });
  }
}
