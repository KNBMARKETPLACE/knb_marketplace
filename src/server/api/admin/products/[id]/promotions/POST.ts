/**
 * POST /api/admin/products/:id/promotions
 *
 * Schedule a promotional price for a product.
 * Deactivates any existing active promotion for the same product
 * to prevent overlapping promotions.
 *
 * Requires: OWNER | ORDER_MANAGER | MARKETING_MANAGER
 */

import type { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { db } from '../../../../../db/client.js';
import { products, productPromotions } from '../../../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { createPromotionSchema } from '../../../../../products/validation.js';
import { writeAuditLog, getClientIp } from '../../../../../auth/audit.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  const id = String(req.params['id']);

  const parsed = createPromotionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
    return;
  }

  const { promotionalPrice, startDate, endDate, isActive } = parsed.data;

  try {
    const existing = await db
      .select({ id: products.id, basePriceCache: products.basePriceCache })
      .from(products)
      .where(eq(products.id, id))
      .limit(1);

    if (!existing[0]) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    const basePrice = parseFloat(existing[0].basePriceCache ?? '0');
    if (promotionalPrice >= basePrice && basePrice > 0) {
      res.status(400).json({
        error: 'Promotional price must be less than the base price',
        basePrice: existing[0].basePriceCache,
      });
      return;
    }

    // Deactivate any existing active promotions for this product
    await db
      .update(productPromotions)
      .set({ isActive: false })
      .where(and(eq(productPromotions.productId, id), eq(productPromotions.isActive, true)));

    const promoId = randomUUID();
    await db.insert(productPromotions).values({
      id: promoId,
      productId: id,
      promotionalPrice: promotionalPrice.toFixed(2),
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      isActive,
    });

    writeAuditLog({
      actorId: req.user?.id ?? null,
      action: 'PRODUCT_PROMOTION_CREATED',
      resource: 'product',
      resourceId: id,
      ipAddress: getClientIp(req),
      diff: { promoId, promotionalPrice, startDate, endDate, isActive },
    });

    res.status(201).json({ ok: true, promotionId: promoId });
  } catch (err) {
    console.error('admin.products.promotions.post.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to create promotion' });
  }
}
