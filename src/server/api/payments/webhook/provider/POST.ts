/**
 * POST /api/payments/webhook/:provider
 *
 * Receives and processes payment provider webhook events.
 *
 * Security & idempotency rules (CRITICAL):
 *   1. HMAC signature verified BEFORE any payload is read or trusted.
 *   2. event_id checked in payment_webhook_events — duplicate events
 *      return 200 immediately without re-processing.
 *   3. All DB mutations happen inside a single transaction.
 *   4. Order status transitions ONLY happen via this webhook — never
 *      via browser redirect or client-submitted status.
 *   5. Amount verification: payment amount must match order total_amount
 *      before transitioning to CONFIRMED.
 *
 * Sumundi hook: on CONFIRMED, a scaffolding log is emitted for future
 * stock deduction integration (blocked pending Sumundi API docs).
 */

import type { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { db } from '../../../../db/client.js';
import {
  orders,
  orderStatusHistory,
  paymentTransactions,
  paymentWebhookEvents,
} from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getPaymentAdapter } from '../../../../payments/index.js';
import { getSecret } from '#airo/secrets';

export default async function handler(req: Request, res: Response): Promise<void> {
  const provider = String(req.params['provider'] ?? '');

  const rawBody: Buffer | string = (req as Request & { rawBody?: Buffer }).rawBody ?? req.body;

  const webhookSecret = resolveWebhookSecret(provider);

  const signatureHeader = String(
    req.headers['x-paystack-signature'] ??
    req.headers['x-knb-signature'] ??
    req.headers['x-webhook-signature'] ??
    ''
  );

  let adapter;
  try {
    adapter = getPaymentAdapter(provider);
  } catch {
    res.status(400).json({ error: `Unknown payment provider: ${provider}` });
    return;
  }

  const signatureValid = adapter.verifyWebhookSignature(rawBody, signatureHeader, webhookSecret);
  if (!signatureValid) {
    console.warn('webhook.signature.invalid', { provider, ip: req.ip });
    res.status(401).json({ error: 'Invalid webhook signature' });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = typeof rawBody === 'string'
      ? JSON.parse(rawBody)
      : Buffer.isBuffer(rawBody)
        ? JSON.parse(rawBody.toString('utf8'))
        : (rawBody as Record<string, unknown>);
  } catch {
    res.status(400).json({ error: 'Invalid JSON payload' });
    return;
  }

  let parsed;
  try {
    parsed = adapter.parseWebhookPayload(body);
  } catch (err) {
    console.error('webhook.parse.error', { provider, error: String(err) });
    res.status(400).json({ error: 'Failed to parse webhook payload' });
    return;
  }

  const { eventId, reference, status, amount, currency } = parsed;

  // Idempotency check
  const existingEvent = await db
    .select({ id: paymentWebhookEvents.id, processedAt: paymentWebhookEvents.processedAt })
    .from(paymentWebhookEvents)
    .where(eq(paymentWebhookEvents.eventId, eventId))
    .limit(1);

  if (existingEvent[0]) {
    console.info('webhook.duplicate.skipped', { eventId, provider });
    res.status(200).json({ ok: true, duplicate: true });
    return;
  }

  try {
    await db.transaction(async (tx) => {
      // Record webhook event (idempotency anchor)
      await tx.insert(paymentWebhookEvents).values({
        id: randomUUID(),
        eventId,
        provider,
        payload: body,
        processedAt: null,
        processingError: null,
      });

      // Find payment transaction by reference
      const txRows = await tx
        .select({
          id: paymentTransactions.id,
          orderId: paymentTransactions.orderId,
          amount: paymentTransactions.amount,
          status: paymentTransactions.status,
        })
        .from(paymentTransactions)
        .where(eq(paymentTransactions.reference, reference))
        .limit(1);

      const paymentTx = txRows[0];
      if (!paymentTx) {
        console.warn('webhook.unknown.reference', { reference, provider });
        await tx
          .update(paymentWebhookEvents)
          .set({ processingError: `Unknown reference: ${reference}` })
          .where(eq(paymentWebhookEvents.eventId, eventId));
        return;
      }

      // Update payment transaction status
      const newTxStatus = status === 'SUCCESS' ? 'SUCCESS' : status === 'PENDING' ? 'PENDING' : 'FAILED';
      await tx
        .update(paymentTransactions)
        .set({
          status: newTxStatus,
          rawResponse: { eventId, reference, status, amount, currency, rawStatus: parsed.rawStatus },
          verifiedAt: status === 'SUCCESS' ? new Date() : null,
        })
        .where(eq(paymentTransactions.id, paymentTx.id));

      if (status === 'SUCCESS') {
        const orderRows = await tx
          .select({
            id: orders.id,
            orderNumber: orders.orderNumber,
            totalAmount: orders.totalAmount,
            status: orders.status,
          })
          .from(orders)
          .where(eq(orders.id, paymentTx.orderId))
          .limit(1);

        const order = orderRows[0];
        if (!order) throw new Error(`Order not found for transaction: ${paymentTx.id}`);

        if (order.status !== 'AWAITING_PAYMENT') {
          console.info('webhook.order.already.transitioned', { orderId: order.id, currentStatus: order.status });
        } else {
          const orderTotal = parseFloat(order.totalAmount);
          const tolerance = 0.01;
          if (Math.abs(amount - orderTotal) > tolerance) {
            console.error('webhook.amount.mismatch', { orderId: order.id, expected: orderTotal, received: amount });
            await tx.update(orders).set({ status: 'FULFILLMENT_REVIEW' }).where(eq(orders.id, order.id));
            await tx.insert(orderStatusHistory).values({
              id: randomUUID(),
              orderId: order.id,
              status: 'FULFILLMENT_REVIEW',
              note: `Payment amount mismatch: expected GH₵${orderTotal.toFixed(2)}, received GH₵${amount.toFixed(2)}`,
              changedBy: null,
            });
          } else {
            await tx.update(orders).set({ status: 'CONFIRMED' }).where(eq(orders.id, order.id));
            await tx.insert(orderStatusHistory).values({
              id: randomUUID(),
              orderId: order.id,
              status: 'CONFIRMED',
              note: `Payment confirmed via ${provider} (ref: ${reference})`,
              changedBy: null,
            });
            // 🔧 Sumundi stock deduction hook (scaffolded — blocked pending API docs)
            console.info('sumundi.stock.commit.pending', {
              orderId: order.id,
              orderNumber: order.orderNumber,
              note: 'Sumundi stock deduction not yet implemented — awaiting API documentation',
            });
          }
        }
      } else if (status === 'FAILED') {
        const orderRows = await tx
          .select({ id: orders.id, status: orders.status })
          .from(orders)
          .where(eq(orders.id, paymentTx.orderId))
          .limit(1);

        const order = orderRows[0];
        if (order && order.status === 'AWAITING_PAYMENT') {
          await tx.update(orders).set({ status: 'PAYMENT_FAILED' }).where(eq(orders.id, order.id));
          await tx.insert(orderStatusHistory).values({
            id: randomUUID(),
            orderId: order.id,
            status: 'PAYMENT_FAILED',
            note: `Payment failed via ${provider} (ref: ${reference})`,
            changedBy: null,
          });
        }
      }

      await tx
        .update(paymentWebhookEvents)
        .set({ processedAt: new Date() })
        .where(eq(paymentWebhookEvents.eventId, eventId));
    });

    res.status(200).json({ ok: true });
  } catch (err) {
    console.error('webhook.processing.error', { eventId, provider, error: String(err) });
    // Best-effort: record processing error on the webhook event
    try {
      await db
        .update(paymentWebhookEvents)
        .set({ processingError: String(err) })
        .where(eq(paymentWebhookEvents.eventId, eventId));
    } catch {
      // Ignore secondary failure — don't mask the original error
    }
    res.status(500).json({ error: 'Webhook processing failed' });
  }
}

function resolveWebhookSecret(provider: string): string {
  if (provider === 'paystack') {
    const s1 = getSecret('PAYSTACK_WEBHOOK_SECRET');
    const s2 = getSecret('PAYSTACK_SECRET_KEY');
    return (typeof s1 === 'string' ? s1 : null) ?? (typeof s2 === 'string' ? s2 : null) ?? '';
  }
  if (provider === 'mock') return 'mock-secret';
  const s = getSecret(`${provider.toUpperCase()}_WEBHOOK_SECRET`);
  return typeof s === 'string' ? s : '';
}
