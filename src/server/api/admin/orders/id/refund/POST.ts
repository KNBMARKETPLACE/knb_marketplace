/**
 * POST /api/admin/orders/:id/refund
 *
 * Record a full or partial refund against an order.
 * Role: OWNER only (financial mutation — requires highest privilege).
 *
 * Body: { amount: number, reason: string, transactionId?: string }
 *
 * - Validates the order is in a refundable state.
 * - Inserts a refund record (status PENDING — actual provider call is out of scope
 *   until a payment provider is selected).
 * - Updates order status to REFUNDED (full) or PARTIALLY_REFUNDED (partial).
 * - Writes status history + audit log.
 */

import type { Request, Response } from 'express';
import { z } from 'zod';
import { randomUUID } from 'crypto';
import { db } from '../../../../../db/client.js';
import { orders, orderStatusHistory, refunds, paymentTransactions } from '../../../../../db/schema.js';
import { desc, eq } from 'drizzle-orm';
import { REFUNDABLE_STATUSES } from '../../../../../admin/order-state-machine.js';
import { writeAuditLog, auditContext } from '../../../../../admin/audit.js';

const paramsSchema = z.object({
  id: z.string().uuid(),
});

const bodySchema = z.object({
  amount: z.number().positive('Refund amount must be positive'),
  reason: z.string().min(1).max(1000),
  /** Optional: pin refund to a specific payment transaction */
  transactionId: z.string().uuid().optional(),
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
  const { amount, reason, transactionId } = bodyParsed.data;
  const { actorId, ipAddress } = auditContext(req);

  try {
    const [order] = await db
      .select({ id: orders.id, status: orders.status, totalAmount: orders.totalAmount })
      .from(orders)
      .where(eq(orders.id, id))
      .limit(1);

    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    if (!REFUNDABLE_STATUSES.has(order.status)) {
      res.status(422).json({
        error: 'Order is not in a refundable state',
        currentStatus: order.status,
        refundableStatuses: Array.from(REFUNDABLE_STATUSES),
      });
      return;
    }

    const orderTotal = parseFloat(order.totalAmount);
    if (amount > orderTotal) {
      res.status(422).json({
        error: 'Refund amount exceeds order total',
        orderTotal,
        requestedAmount: amount,
      });
      return;
    }

    // Resolve payment transaction to attach refund to
    let resolvedTransactionId = transactionId;
    if (!resolvedTransactionId) {
      const [latestTx] = await db
        .select({ id: paymentTransactions.id })
        .from(paymentTransactions)
        .where(eq(paymentTransactions.orderId, id))
        .orderBy(desc(paymentTransactions.createdAt))
        .limit(1);

      if (!latestTx) {
        res.status(422).json({ error: 'No payment transaction found for this order' });
        return;
      }
      resolvedTransactionId = latestTx.id;
    }

    const isFullRefund = Math.abs(amount - orderTotal) < 0.01;
    const newStatus = isFullRefund ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
    const now = new Date();

    let refundId: string | undefined;
    void refundId;

    await db.transaction(async (tx) => {
      await tx.insert(refunds).values({
        id: randomUUID(),
        paymentTransactionId: resolvedTransactionId!,
        amount: amount.toFixed(2),
        reason,
        status: 'PENDING',
        initiatedBy: actorId ?? null,
      });

      // MySQL returns insertId on the result object
      // We'll fetch the refund id after insert for the response
      await tx
        .update(orders)
        .set({ status: newStatus as typeof orders.$inferInsert.status, updatedAt: now })
        .where(eq(orders.id, id));

      await tx.insert(orderStatusHistory).values({
        id: randomUUID(),
        orderId: id,
        status: newStatus as string,
        note: `Refund of GH₵${amount.toFixed(2)} initiated. Reason: ${reason}`,
        changedBy: actorId ?? null,
      });
    });

    await writeAuditLog({
      actorId,
      action: 'ORDER_REFUND',
      resource: 'orders',
      resourceId: id,
      ipAddress,
      diff: {
        before: { status: order.status, totalAmount: order.totalAmount },
        after: { status: newStatus, refundAmount: amount, reason },
      },
    });

    res.status(201).json({
      ok: true,
      orderId: id,
      newStatus,
      refundAmount: amount,
      isFullRefund,
    });
  } catch (err) {
    console.error('admin.orders.refund.error', { id, error: String(err) });
    res.status(500).json({ error: 'Failed to process refund' });
  }
}
