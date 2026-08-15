/**
 * POST /api/checkout/order
 *
 * Creates an order from a validated cart. Uses the Phase 6 calculation
 * engine to compute server-authoritative totals — the client NEVER submits prices.
 *
 * Flow:
 *   1. Validate request payload
 *   2. Validate delivery address (Ghana Address Engine)
 *   3. calculateOrder() → authoritative totals + line items
 *   4. Insert order + order_items + initial order_status_history in a transaction
 *   5. If coupon used: insert coupon_usage + increment coupons.uses_count
 *   6. Return { orderId, orderNumber, totalAmount, currency }
 *
 * Auth: optional — supports authenticated users and guests (guestEmail required).
 */

import type { Request, Response } from 'express';
import { z } from 'zod';
import { randomUUID } from 'crypto';
import { db } from '../../../db/client.js';
import { orders, orderItems, orderStatusHistory, coupons, couponUsage } from '../../../db/schema.js';
import { eq, sql } from 'drizzle-orm';
import { calculateSchema, calculateOrder } from '../../../checkout/calculator.js';
import { validateAddress } from '../../../checkout/address.js';
import { generateOrderNumber, generateIdempotencyKey } from '../../../orders/order-number.js';

const orderSchema = z.object({
  items: calculateSchema.shape.items,
  deliveryZoneId: calculateSchema.shape.deliveryZoneId,
  couponCode: z.string().optional(),
  deliveryAddress: z.record(z.unknown()),
  guestEmail: z.string().email('Valid email required for guest checkout').optional(),
});

export default async function handler(req: Request, res: Response): Promise<void> {
  const parsed = orderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
    return;
  }

  const { items, deliveryZoneId, couponCode, deliveryAddress, guestEmail } = parsed.data;
  const userId = req.user?.id ?? null;

  if (!userId && !guestEmail) {
    res.status(400).json({ error: 'guestEmail is required for guest checkout' });
    return;
  }

  // Validate delivery address
  const addressResult = validateAddress(deliveryAddress);
  if (!addressResult.ok) {
    res.status(400).json({ error: 'Invalid delivery address', fieldErrors: addressResult.fieldErrors });
    return;
  }

  // Server-authoritative totals
  const calcResult = await calculateOrder({ items, deliveryZoneId, couponCode }, userId);
  if (!calcResult.ok) {
    const statusMap: Record<string, number> = {
      PRODUCT_NOT_FOUND: 404,
      PRODUCT_UNAVAILABLE: 422,
      ZONE_NOT_FOUND: 422,
      COUPON_INVALID: 422,
      VALIDATION_ERROR: 400,
    };
    res.status(statusMap[calcResult.code] ?? 422).json({ error: calcResult.error, code: calcResult.code });
    return;
  }

  const { subtotal, discount, shippingFee, total, lineItems, coupon } = calcResult.result;

  // Immutable address snapshot
  const addressSnapshot = {
    recipientName: addressResult.data.recipientName,
    phonePrimary: addressResult.data.phonePrimary,
    phoneSecondary: addressResult.data.phoneSecondary ?? null,
    region: addressResult.data.region,
    city: addressResult.data.city,
    digitalAddress: 'digitalAddress' in addressResult.data ? (addressResult.data.digitalAddress ?? null) : null,
    streetLandmarkDescription: addressResult.data.streetLandmarkDescription,
    countryCode: addressResult.data.countryCode,
    snapshotAt: new Date().toISOString(),
  };

  const orderId = randomUUID();
  const orderNumber = generateOrderNumber();
  const idempotencyKey = generateIdempotencyKey();

  try {
    await db.transaction(async (tx) => {
      await tx.insert(orders).values({
        id: orderId,
        orderNumber,
        userId,
        guestEmail: guestEmail ?? null,
        currencyCode: 'GHS',
        subtotalAmount: subtotal,
        discountAmount: discount,
        shippingAmount: shippingFee,
        totalAmount: total,
        status: 'AWAITING_PAYMENT',
        shippingAddressSnapshot: addressSnapshot,
        idempotencyKey,
        syncStatus: 'PENDING',
      });

      for (const item of lineItems) {
        await tx.insert(orderItems).values({
          id: randomUUID(),
          orderId,
          productId: item.productId,
          sku: item.sku,
          titleSnapshot: item.title,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          totalPrice: item.lineTotal,
        });
      }

      await tx.insert(orderStatusHistory).values({
        id: randomUUID(),
        orderId,
        status: 'AWAITING_PAYMENT',
        note: 'Order created — awaiting payment',
        changedBy: userId ?? null,
      });

      if (coupon) {
        const couponRows = await tx
          .select({ id: coupons.id })
          .from(coupons)
          .where(eq(coupons.code, coupon.code.toUpperCase()))
          .limit(1);

        if (couponRows[0]) {
          const couponId = couponRows[0].id;
          await tx.update(orders).set({ couponId }).where(eq(orders.id, orderId));
          await tx.insert(couponUsage).values({ id: randomUUID(), couponId, userId, orderId });
          await tx.update(coupons)
            .set({ usesCount: sql`${coupons.usesCount} + 1` })
            .where(eq(coupons.id, couponId));
        }
      }
    });

    res.status(201).json({ orderId, orderNumber, totalAmount: total, currency: 'GHS' });
  } catch (err) {
    console.error('api.checkout.order.post.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to create order' });
  }
}
