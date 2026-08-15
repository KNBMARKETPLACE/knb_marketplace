/**
 * PUT /api/admin/products/:id/merchandising
 *
 * Update KNB-owned merchandising fields for a product.
 * Sumundi-owned fields (sku, base_price_cache, sumundi_product_id) are
 * never modified by this endpoint.
 *
 * Requires: OWNER | ORDER_MANAGER | MARKETING_MANAGER
 */

import type { Request, Response } from 'express';
import { db } from '../../../../../db/client.js';
import { products, productCategories } from '../../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { merchandisingUpdateSchema } from '../../../../../products/validation.js';
import { writeAuditLog, getClientIp } from '../../../../../auth/audit.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  const id = String(req.params['id']);

  const parsed = merchandisingUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
    return;
  }

  const { description, seoTitle, seoDescription, categoryIds, isVisible, isFeatured } = parsed.data;

  try {
    // Verify product exists
    const existing = await db
      .select({ id: products.id, title: products.title })
      .from(products)
      .where(eq(products.id, id))
      .limit(1);

    if (!existing[0]) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    // ── Update KNB-owned fields ────────────────────────────────────────────
    type ProductUpdate = {
      description?: string;
      seoTitle?: string;
      seoDescription?: string;
      isVisible?: boolean;
      isFeatured?: boolean;
    };
    const updates: ProductUpdate = {};
    const diffRecord: Record<string, unknown> = {};

    if (description !== undefined) { updates.description = description; diffRecord.description = description; }
    if (seoTitle !== undefined) { updates.seoTitle = seoTitle; diffRecord.seoTitle = seoTitle; }
    if (seoDescription !== undefined) { updates.seoDescription = seoDescription; diffRecord.seoDescription = seoDescription; }
    if (isVisible !== undefined) { updates.isVisible = isVisible; diffRecord.isVisible = isVisible; }
    if (isFeatured !== undefined) { updates.isFeatured = isFeatured; diffRecord.isFeatured = isFeatured; }

    if (Object.keys(updates).length > 0) {
      await db.update(products).set(updates).where(eq(products.id, id));
    }

    // ── Update category assignments ────────────────────────────────────────
    if (categoryIds !== undefined) {
      await db.delete(productCategories).where(eq(productCategories.productId, id));
      if (categoryIds.length > 0) {
        await db.insert(productCategories).values(
          categoryIds.map((catId) => ({ productId: id, categoryId: catId }))
        );
      }
      diffRecord.categoryIds = categoryIds;
    }

    writeAuditLog({
      actorId: req.user?.id ?? null,
      action: 'PRODUCT_MERCHANDISING_UPDATED',
      resource: 'product',
      resourceId: id,
      ipAddress: getClientIp(req),
      diff: diffRecord,
    });

    res.json({ ok: true, productId: id });
  } catch (err) {
    console.error('admin.products.merchandising.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to update product' });
  }
}
