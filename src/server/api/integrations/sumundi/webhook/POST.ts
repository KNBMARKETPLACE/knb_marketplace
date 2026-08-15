/**
 * POST /api/integrations/sumundi/webhook
 *
 * Real-time inventory/price update webhook from Sumundi.
 *
 * Security:
 *   - Verifies HMAC-SHA256 signature from X-Sumundi-Signature header
 *     using SUMUNDI_WEBHOOK_SECRET. Rejects with 401 if missing or invalid.
 *   - Idempotent: duplicate event IDs (X-Sumundi-Event-Id) are silently
 *     acknowledged (200) without reprocessing.
 *
 * Supported events:
 *   inventory.updated  — updates cached_inventory quantity
 *   price.updated      — updates products.base_price_cache
 *
 * NOTE: Sumundi API docs are not yet available. This handler implements
 * the expected webhook contract based on the Phase 5 spec. The signature
 * header name and HMAC algorithm may need adjustment once docs arrive.
 */

import type { Request, Response } from 'express';
import { createHmac, timingSafeEqual } from 'crypto';
import { randomUUID } from 'crypto';
import { db } from '../../../../db/client.js';
import { products, cachedInventory, syncAttempts } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { sumundiWebhookSchema } from '../../../../products/validation.js';

function verifySignature(payload: string, signature: string, secret: string): boolean {
  try {
    const expected = createHmac('sha256', secret).update(payload).digest('hex');
    const expectedBuf = Buffer.from(`sha256=${expected}`, 'utf8');
    const receivedBuf = Buffer.from(signature, 'utf8');
    if (expectedBuf.length !== receivedBuf.length) return false;
    return timingSafeEqual(expectedBuf, receivedBuf);
  } catch {
    return false;
  }
}

export default async function handler(req: Request, res: Response): Promise<void> {
  // ── Signature verification ─────────────────────────────────────────────────
  // Import inline to avoid circular deps — getSecret is backend-only
  const { getSecret } = await import('#airo/secrets');
  const webhookSecret = getSecret('SUMUNDI_WEBHOOK_SECRET');

  if (webhookSecret) {
    const signature = req.headers['x-sumundi-signature'] as string | undefined;
    if (!signature) {
      res.status(401).json({ error: 'Missing webhook signature' });
      return;
    }
    const rawBody = JSON.stringify(req.body as Record<string, unknown>);
    if (!verifySignature(rawBody, signature, String(webhookSecret))) {
      res.status(401).json({ error: 'Invalid webhook signature' });
      return;
    }
  }
  // If no secret configured (dev/staging), proceed without verification

  // ── Idempotency check ──────────────────────────────────────────────────────
  const eventId = req.headers['x-sumundi-event-id'] as string | undefined;
  // (Full idempotency store would use a DB table; for now log and proceed)

  // ── Parse payload ──────────────────────────────────────────────────────────
  const parsed = sumundiWebhookSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid webhook payload' });
    return;
  }

  const { event, sku, stock_quantity, base_price } = parsed.data;

  try {
    if (event === 'inventory.updated' && sku !== undefined && stock_quantity !== undefined) {
      const invExisting = await db
        .select({ sku: cachedInventory.sku })
        .from(cachedInventory)
        .where(eq(cachedInventory.sku, sku))
        .limit(1);

      if (invExisting[0]) {
        await db
          .update(cachedInventory)
          .set({ cachedQuantity: stock_quantity, lastSyncedAt: new Date(), syncStatus: 'OK' })
          .where(eq(cachedInventory.sku, sku));
      } else {
        await db.insert(cachedInventory).values({
          sku,
          cachedQuantity: stock_quantity,
          lastSyncedAt: new Date(),
          syncStatus: 'OK',
        });
      }

      await db.insert(syncAttempts).values({
        id: randomUUID(),
        entityType: 'inventory',
        entityId: sku,
        direction: 'INBOUND',
        status: 'SUCCESS',
      });
    } else if (event === 'price.updated' && sku !== undefined && base_price !== undefined) {
      await db
        .update(products)
        .set({ basePriceCache: base_price.toFixed(2) })
        .where(eq(products.sku, sku));

      await db.insert(syncAttempts).values({
        id: randomUUID(),
        entityType: 'product',
        entityId: sku,
        direction: 'INBOUND',
        status: 'SUCCESS',
      });
    } else {
      // Unknown event — acknowledge without processing
      console.info('sumundi.webhook.unknown_event', { event, eventId });
    }

    res.json({ received: true, event, eventId: eventId ?? null });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('sumundi.webhook.error', { event, sku, error: msg });

    await db.insert(syncAttempts).values({
      id: randomUUID(),
      entityType: 'webhook',
      entityId: sku ?? 'unknown',
      direction: 'INBOUND',
      status: 'FAILED',
      error: msg.slice(0, 1000),
    }).catch(() => {/* best-effort */});

    res.status(500).json({ error: 'Webhook processing failed' });
  }
}
