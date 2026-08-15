/**
 * POST /api/payments/initialize
 *
 * Initializes a payment session with the configured payment provider.
 *
 * Flow:
 *   1. Validate { orderId, guestEmail?, provider? }
 *   2. Fetch order — verify ownership (userId or guest email match)
 *   3. Confirm status is 'AWAITING_PAYMENT'
 *   4. Call payment adapter initializePayment()
 *   5. Insert payment_transactions record (status: INITIALIZED)
 *   6. Return { checkoutUrl, reference, provider, transactionId }
 *
 * Auth: optional (supports guest checkout with guestEmail verification).
 */

import type { Request, Response } from 'express';
import { z } from 'zod';
import { randomUUID } from 'crypto';
import { db } from '../../../db/client.js';
import { orders, paymentTransactions } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getPaymentAdapter, resolveProviderId } from '../../../payments/index.js';

const initializeSchema = z.object({
  orderId: z.string().uuid('orderId must be a valid UUID'),
  guestEmail: z.string().email().optional(),
  provider: z.enum(['paystack', 'mock']).optional().default('paystack'),
});

export default async function handler(req: Request, res: Response): Promise<void> {
  const parsed = initializeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
    return;
  }

  const { orderId, guestEmail, provider: requestedProvider } = parsed.data;
  const userId = req.user?.id ?? null;

  try {
    const orderRows = await db
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        userId: orders.userId,
        guestEmail: orders.guestEmail,
        totalAmount: orders.totalAmount,
        currencyCode: orders.currencyCode,
        status: orders.status,
      })
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);

    const order = orderRows[0];
    if (!order) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    // Ownership check (IDOR prevention)
    if (order.userId) {
      if (!userId || order.userId !== userId) {
        res.status(403).json({ error: 'Access denied' });
        return;
      }
    } else {
      if (!guestEmail || order.guestEmail !== guestEmail) {
        res.status(403).json({ error: 'Access denied — guestEmail does not match order' });
        return;
      }
    }

    if (order.status !== 'AWAITING_PAYMENT') {
      res.status(422).json({
        error: `Cannot initialize payment for order in status: ${order.status}`,
        status: order.status,
      });
      return;
    }

    const providerId = resolveProviderId(requestedProvider);
    const adapter = getPaymentAdapter(requestedProvider);

    const customerEmail = req.user?.email ?? guestEmail ?? order.guestEmail ?? 'customer@knbqt.com';
    const customerPhone = req.user?.phone ?? '';
    const protocol = req.protocol;
    const host = req.get('host') ?? 'localhost';
    const callbackUrl = `${protocol}://${host}/api/payments/webhook/${providerId}`;

    const paymentResult = await adapter.initializePayment({
      orderId: order.id,
      orderNumber: order.orderNumber,
      amount: parseFloat(order.totalAmount),
      currency: order.currencyCode,
      email: customerEmail,
      phone: customerPhone,
      callbackUrl,
    });

    const transactionId = randomUUID();
    await db.insert(paymentTransactions).values({
      id: transactionId,
      orderId: order.id,
      provider: providerId,
      reference: paymentResult.reference,
      amount: order.totalAmount,
      currency: order.currencyCode,
      status: 'INITIALIZED',
      rawResponse: null,
    });

    res.status(201).json({
      checkoutUrl: paymentResult.paymentUrl,
      reference: paymentResult.reference,
      provider: providerId,
      transactionId,
    });
  } catch (err) {
    console.error('api.payments.initialize.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to initialize payment' });
  }
}
