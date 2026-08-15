/**
 * PUT /api/admin/orders/:id/status
 *
 * Advance an order through the admin-controlled state machine.
 * Roles: OWNER, ORDER_MANAGER
 *
 * Body: { status: string, note?: string }
 *
 * Validates the transition, updates the order, writes a status history entry,
 * and records an audit log.
 */

import type { Request, Response } from 'express';
import { z } from 'zod';
import { randomUUID } from 'crypto';
import { db } from '../../../../../db/client.js';
import { orders, orderStatusHistory } from '../../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { canTransition, getAllowedTransitions } from '../../../../../admin/order-state-machine.js';
import { writeAuditLog, auditContext } from '../../../../../admin/audit.js';

const paramsSchema = z.object({
  id: z.string().uuid('orderId must be a valid UUID'),
});

const bodySchema = z.object({
  status: z.string().min(1),
  note: z.string().max(1000).optional(),
});

export default async function handler(req: Request, res: Response): Promise<void> {
  const paramsParsed = paramsSchema.safeParse(req.params);
  if (!paramsParsed.success) {
    res.status(400).json({ error: 'Invalid order ID' });
    return;
  }

  const bodyParsed = bodySchema.safeParse(req.body);
  if (!bodyParsed.success) {
    res.status(400).json({ error: 'Validation failed', details: bodyParsed.error.flatten() });
    return;
  }

  const { id } = paramsParsed.data;
  const { status: newStatus, note } = bodyParsed.data;
  const { actorId, ipAddress } = auditContext(req);

  try {
    const [order] = await db
      .select({ id: orders.id, status: orders.status, orderNumber: orders.orderNumber })
      .from(orders)
      .where(eq(orders.id, id))
      .limit(1);

    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    if (!canTransition(order.status, newStatus)) {
      res.status(422).json({
        error: 'Invalid status transition',
        from: order.status,
        to: newStatus,
        allowed: getAllowedTransitions(order.status),
      });
      return;
    }

    const now = new Date();

    await db.transaction(async (tx) => {
      await tx
        .update(orders)
        .set({ status: newStatus as typeof orders.$inferInsert.status, updatedAt: now })
        .where(eq(orders.id, id));

      await tx.insert(orderStatusHistory).values({
        id: randomUUID(),
        orderId: id,
        status: newStatus as string,
        note: note ?? null,
        changedBy: actorId ?? null,
      });
    });

    await writeAuditLog({
      actorId,
      action: 'ORDER_STATUS_UPDATE',
      resource: 'orders',
      resourceId: id,
      ipAddress,
      diff: { before: { status: order.status }, after: { status: newStatus, note } },
    });

    res.json({ ok: true, orderId: id, status: newStatus });
  } catch (err) {
    console.error('admin.orders.status.error', { id, error: String(err) });
    res.status(500).json({ error: 'Failed to update order status' });
  }
}
