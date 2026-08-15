/**
 * GET /api/orders/:id
 *
 * Retrieve a single order with line items, status history, and payment summary.
 *
 * Access control (IDOR prevention):
 *   - Authenticated users: order.userId must match req.user.id
 *   - Privileged roles (OWNER, ORDER_MANAGER): can access any order
 *   - Guest orders: must supply ?guestEmail= matching order.guest_email
 */

import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { orders, orderItems, orderStatusHistory, paymentTransactions } from '../../../db/schema.js';
import { eq, desc } from 'drizzle-orm';

const ADMIN_ROLES = ['OWNER', 'ORDER_MANAGER'] as const;

export default async function handler(req: Request, res: Response): Promise<void> {
  const orderId = String(req.params['id'] ?? '');
  const userId = req.user?.id ?? null;
  const userRole = req.user?.role ?? null;
  const guestEmail = String(req.query['guestEmail'] ?? '');

  try {
    const orderRows = await db
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        userId: orders.userId,
        guestEmail: orders.guestEmail,
        currencyCode: orders.currencyCode,
        subtotalAmount: orders.subtotalAmount,
        discountAmount: orders.discountAmount,
        shippingAmount: orders.shippingAmount,
        totalAmount: orders.totalAmount,
        status: orders.status,
        shippingAddressSnapshot: orders.shippingAddressSnapshot,
        syncStatus: orders.syncStatus,
        createdAt: orders.createdAt,
        updatedAt: orders.updatedAt,
      })
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);

    const order = orderRows[0];
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    // Access control
    const isAdmin = userRole && (ADMIN_ROLES as readonly string[]).includes(userRole);
    if (!isAdmin) {
      if (order.userId) {
        if (!userId || order.userId !== userId) {
          res.status(403).json({ error: 'Access denied' });
          return;
        }
      } else {
        if (!guestEmail || order.guestEmail !== guestEmail) {
          res.status(403).json({ error: 'Access denied — provide guestEmail query parameter' });
          return;
        }
      }
    }

    const items = await db
      .select({
        id: orderItems.id,
        productId: orderItems.productId,
        sku: orderItems.sku,
        titleSnapshot: orderItems.titleSnapshot,
        unitPrice: orderItems.unitPrice,
        quantity: orderItems.quantity,
        totalPrice: orderItems.totalPrice,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId));

    const history = await db
      .select({
        id: orderStatusHistory.id,
        status: orderStatusHistory.status,
        note: orderStatusHistory.note,
        createdAt: orderStatusHistory.createdAt,
      })
      .from(orderStatusHistory)
      .where(eq(orderStatusHistory.orderId, orderId))
      .orderBy(desc(orderStatusHistory.createdAt));

    const payments = await db
      .select({
        id: paymentTransactions.id,
        provider: paymentTransactions.provider,
        reference: paymentTransactions.reference,
        amount: paymentTransactions.amount,
        currency: paymentTransactions.currency,
        status: paymentTransactions.status,
        createdAt: paymentTransactions.createdAt,
        verifiedAt: paymentTransactions.verifiedAt,
      })
      .from(paymentTransactions)
      .where(eq(paymentTransactions.orderId, orderId))
      .orderBy(desc(paymentTransactions.createdAt));

    res.json({
      order: {
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        currencyCode: order.currencyCode,
        subtotalAmount: order.subtotalAmount,
        discountAmount: order.discountAmount,
        shippingAmount: order.shippingAmount,
        totalAmount: order.totalAmount,
        shippingAddress: order.shippingAddressSnapshot,
        syncStatus: order.syncStatus,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
      },
      items,
      statusHistory: history,
      payments,
    });
  } catch (err) {
    console.error('api.orders.get.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to fetch order' });
  }
}
