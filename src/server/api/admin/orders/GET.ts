/**
 * GET /api/admin/orders
 *
 * Paginated, filterable order list for admin users.
 * Roles: OWNER, ORDER_MANAGER, CUSTOMER_SUPPORT
 *
 * Query params:
 *   page        (default 1)
 *   limit       (default 20, max 100)
 *   status      filter by order status
 *   search      order number, customer email, or guest email (partial match)
 *   dateFrom    ISO date string (inclusive)
 *   dateTo      ISO date string (inclusive)
 */

import type { Request, Response } from 'express';
import { z } from 'zod';
import { db } from '../../../db/client.js';
import { orders } from '../../../db/schema.js';
import { and, desc, eq, gte, like, lte, or, sql } from 'drizzle-orm';

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.string().optional(),
  search: z.string().max(128).optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
});

export default async function handler(req: Request, res: Response): Promise<void> {
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid query parameters', details: parsed.error.flatten() });
    return;
  }

  const { page, limit, status, search, dateFrom, dateTo } = parsed.data;
  const offset = (page - 1) * limit;

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const conditions: any[] = [];

    if (status) {
      conditions.push(eq(orders.status, status as 'AWAITING_PAYMENT' | 'CONFIRMED' | 'PROCESSING' | 'SHIPPED' | 'DELIVERED' | 'PAYMENT_FAILED' | 'FULFILLMENT_REVIEW' | 'CANCELLED' | 'REFUNDED'));
    }

    if (search) {
      const pattern = `%${search}%`;
      conditions.push(
        or(
          like(orders.orderNumber, pattern),
          like(orders.guestEmail, pattern),
        )
      );
    }

    if (dateFrom) {
      conditions.push(gte(orders.createdAt, new Date(dateFrom)));
    }

    if (dateTo) {
      const to = new Date(dateTo);
      to.setHours(23, 59, 59, 999);
      conditions.push(lte(orders.createdAt, to));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, countResult] = await Promise.all([
      db
        .select({
          id: orders.id,
          orderNumber: orders.orderNumber,
          status: orders.status,
          totalAmount: orders.totalAmount,
          currencyCode: orders.currencyCode,
          userId: orders.userId,
          guestEmail: orders.guestEmail,
          syncStatus: orders.syncStatus,
          createdAt: orders.createdAt,
          updatedAt: orders.updatedAt,
        })
        .from(orders)
        .where(where)
        .orderBy(desc(orders.createdAt))
        .limit(limit)
        .offset(offset),

      db
        .select({ count: sql<number>`COUNT(*)` })
        .from(orders)
        .where(where),
    ]);

    const total = Number(countResult[0]?.count ?? 0);

    res.json({
      data: rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err) {
    console.error('admin.orders.list.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
}
