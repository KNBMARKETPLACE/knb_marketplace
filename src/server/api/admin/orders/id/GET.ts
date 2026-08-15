/**
 * GET /api/admin/orders/:id
 *
 * Full order detail for admin — includes line items, address snapshot,
 * payment transactions, status history timeline, and customer info.
 * Roles: OWNER, ORDER_MANAGER, CUSTOMER_SUPPORT
 */

import type { Request, Response } from 'express';
import { z } from 'zod';
import { db } from '../../../../db/client.js';
import {
  orders,
  orderItems,
  orderStatusHistory,
  paymentTransactions,
  users,
} from '../../../../db/schema.js';
import { desc, eq } from 'drizzle-orm';

const paramsSchema = z.object({
  id: z.string().uuid('orderId must be a valid UUID'),
});

export default async function handler(req: Request, res: Response): Promise<void> {
  const parsed = paramsSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid order ID', details: parsed.error.flatten() });
    return;
  }

  const { id } = parsed.data;

  try {
    const [order] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, id))
      .limit(1);

    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    // Fetch customer info if registered user
    let customer: { id: string; email: string; phone: string | null; role: string } | null = null;
    if (order.userId) {
      const [u] = await db
        .select({ id: users.id, email: users.email, phone: users.phone, role: users.role })
        .from(users)
        .where(eq(users.id, order.userId))
        .limit(1);
      customer = u ?? null;
    }

    const [items, history, payments] = await Promise.all([
      db
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, id)),

      db
        .select()
        .from(orderStatusHistory)
        .where(eq(orderStatusHistory.orderId, id))
        .orderBy(desc(orderStatusHistory.createdAt)),

      db
        .select({
          id: paymentTransactions.id,
          provider: paymentTransactions.provider,
          reference: paymentTransactions.reference,
          amount: paymentTransactions.amount,
          status: paymentTransactions.status,
          createdAt: paymentTransactions.createdAt,
        })
        .from(paymentTransactions)
        .where(eq(paymentTransactions.orderId, id))
        .orderBy(desc(paymentTransactions.createdAt)),
    ]);

    res.json({
      order,
      customer,
      items,
      statusHistory: history,
      payments,
    });
  } catch (err) {
    console.error('admin.orders.detail.error', { id, error: String(err) });
    res.status(500).json({ error: 'Failed to fetch order detail' });
  }
}
