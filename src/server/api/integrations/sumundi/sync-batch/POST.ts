/**
 * POST /api/integrations/sumundi/sync-batch
 *
 * Dual-mode ingestion endpoint:
 *
 *   1. Automated push (Sumundi server → KNB):
 *      Authenticated by HMAC-SHA256 of the raw request body, delivered in the
 *      `X-Sumundi-Signature` header as "sha256=<hex>".
 *      Uses `timingSafeEqual` to prevent timing-oracle attacks.
 *      Secret read from SUMUNDI_WEBHOOK_SECRET env var (never exposed to client).
 *
 *   2. Admin manual trigger (POST /api/integrations/sumundi/sync-batch/admin-trigger):
 *      Session-authenticated (OWNER / ORDER_MANAGER). Bypasses HMAC because the
 *      caller is already an authenticated admin. The `req.adminBypass` flag is set
 *      by the admin-trigger route before this handler runs.
 *
 * Ownership rules:
 *   - Updates: base_price_cache, sumundi_product_id, title (DRAFT products only)
 *   - Preserves: KNB description, images, SEO fields, visibility, categories
 *   - Always updates: cached_inventory quantity + last_synced_at
 *
 * Logs every item outcome to sync_attempts.
 * Returns: { synced, created, errors, total }
 */

import type { Request, Response } from 'express';
import { createHmac, timingSafeEqual } from 'crypto';
import { randomUUID } from 'crypto';
import { getSecret } from '#airo/secrets';
import { db } from '../../../../db/client.js';
import { products, cachedInventory, syncAttempts, integrationMappings } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { sumundiSyncBatchSchema } from '../../../../products/validation.js';
import { writeAuditLog, getClientIp } from '../../../../auth/audit.js';

// ── HMAC verification ─────────────────────────────────────────────────────────

/**
 * Verify the X-Sumundi-Signature header against the raw request body.
 * Returns true if the signature is valid or if the admin bypass flag is set.
 * Returns false (and the reason string) if verification fails.
 */
function verifySumundiSignature(
  req: Request & { rawBody?: Buffer; adminBypass?: boolean },
): { ok: true } | { ok: false; reason: string } {
  // Admin-triggered manual sync: already session-authenticated, skip HMAC.
  if (req.adminBypass) return { ok: true };

  const rawSecret = getSecret('SUMUNDI_WEBHOOK_SECRET');
  if (!rawSecret) {
    // Secret not configured — reject automated pushes until it is set.
    return { ok: false, reason: 'SUMUNDI_WEBHOOK_SECRET is not configured on this server.' };
  }
  const secret = String(rawSecret);

  const header = req.headers['x-sumundi-signature'];
  if (!header || typeof header !== 'string') {
    return { ok: false, reason: 'Missing X-Sumundi-Signature header.' };
  }

  // Header format: "sha256=<hex>"
  const [algo, receivedHex] = header.split('=', 2);
  if (algo !== 'sha256' || !receivedHex) {
    return { ok: false, reason: 'Malformed X-Sumundi-Signature — expected "sha256=<hex>".' };
  }

  const rawBody = req.rawBody;
  if (!rawBody || rawBody.length === 0) {
    return { ok: false, reason: 'Raw body unavailable for HMAC verification.' };
  }

  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');

  // Constant-time comparison to prevent timing oracle
  try {
    const expectedBuf = Buffer.from(expected, 'hex');
    const receivedBuf = Buffer.from(receivedHex, 'hex');
    if (expectedBuf.length !== receivedBuf.length) {
      return { ok: false, reason: 'Signature length mismatch.' };
    }
    if (!timingSafeEqual(expectedBuf, receivedBuf)) {
      return { ok: false, reason: 'Signature mismatch.' };
    }
  } catch {
    return { ok: false, reason: 'Signature verification error.' };
  }

  return { ok: true };
}

// ── Slug helper ───────────────────────────────────────────────────────────────

function slugify(title: string, sku: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 200);
  return `${base}-${sku.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
}

// ── Handler ───────────────────────────────────────────────────────────────────

export default async function handler(
  req: Request & { rawBody?: Buffer; adminBypass?: boolean },
  res: Response,
): Promise<void> {
  // ── 1. Signature verification ──────────────────────────────────────────────
  const sigCheck = verifySumundiSignature(req);
  if (!sigCheck.ok) {
    res.status(401).json({ error: 'Unauthorized', detail: sigCheck.reason });
    return;
  }

  // ── 2. Payload validation ──────────────────────────────────────────────────
  const parsed = sumundiSyncBatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payload', details: parsed.error.flatten() });
    return;
  }

  const { items } = parsed.data;
  const ip = getClientIp(req);
  const actorId = req.user?.id ?? null;

  let synced = 0;
  let created = 0;
  const errors: { sku: string; error: string }[] = [];

  // ── 3. Upsert loop ─────────────────────────────────────────────────────────
  for (const item of items) {
    try {
      // ── 3a. Upsert product ─────────────────────────────────────────────────
      const existing = await db
        .select({ id: products.id, status: products.status })
        .from(products)
        .where(eq(products.sku, item.sku))
        .limit(1);

      const priceStr = item.base_price.toFixed(2);

      if (existing[0]) {
        // Preserve KNB merchandising — only update Sumundi-owned fields.
        // Title is only overwritten while the product is still in DRAFT
        // (i.e. not yet reviewed/merchandised by the KNB team).
        await db
          .update(products)
          .set({
            sumundiProductId: item.sumundi_product_id,
            basePriceCache: priceStr,
            ...(existing[0].status === 'DRAFT' ? { title: item.title } : {}),
            status: existing[0].status === 'DRAFT' ? 'ACTIVE' : existing[0].status,
          })
          .where(eq(products.sku, item.sku));
        synced++;
      } else {
        // New product — create as hidden until KNB reviews and enables it.
        const newId = randomUUID();
        await db.insert(products).values({
          id: newId,
          sku: item.sku,
          sumundiProductId: item.sumundi_product_id,
          title: item.title,
          slug: slugify(item.title, item.sku),
          basePriceCache: priceStr,
          status: 'ACTIVE',
          isVisible: false,
        });

        await db.insert(integrationMappings).values({
          id: randomUUID(),
          provider: 'sumundi',
          knbEntityType: 'product',
          knbEntityId: newId,
          externalId: item.sumundi_product_id,
          externalRef: item.sku,
        });

        created++;
      }

      // ── 3b. Upsert cached_inventory ────────────────────────────────────────
      const invExisting = await db
        .select({ sku: cachedInventory.sku })
        .from(cachedInventory)
        .where(eq(cachedInventory.sku, item.sku))
        .limit(1);

      if (invExisting[0]) {
        await db
          .update(cachedInventory)
          .set({
            cachedQuantity: item.stock_quantity,
            lastSyncedAt: new Date(),
            syncStatus: 'OK',
          })
          .where(eq(cachedInventory.sku, item.sku));
      } else {
        await db.insert(cachedInventory).values({
          sku: item.sku,
          cachedQuantity: item.stock_quantity,
          lastSyncedAt: new Date(),
          syncStatus: 'OK',
        });
      }

      // ── 3c. Log success ────────────────────────────────────────────────────
      await db.insert(syncAttempts).values({
        id: randomUUID(),
        entityType: 'product',
        entityId: item.sku,
        direction: 'INBOUND',
        status: 'SUCCESS',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push({ sku: item.sku, error: msg });

      await db.insert(syncAttempts).values({
        id: randomUUID(),
        entityType: 'product',
        entityId: item.sku,
        direction: 'INBOUND',
        status: 'FAILED',
        error: msg.slice(0, 1000),
      }).catch(() => {/* best-effort — don't mask the original error */});
    }
  }

  // ── 4. Audit log ───────────────────────────────────────────────────────────
  writeAuditLog({
    actorId,
    action: 'SUMUNDI_SYNC_BATCH',
    resource: 'product',
    resourceId: null,
    ipAddress: ip,
    diff: {
      total: items.length,
      synced,
      created,
      errorCount: errors.length,
      triggeredBy: req.adminBypass ? 'admin-manual' : 'sumundi-push',
    },
  });

  res.json({ synced, created, errors, total: items.length });
}
