/**
 * POST /api/admin/products/:id/images
 *
 * Add an image to a product's gallery.
 * If isPrimary = true, demotes all other images for this product.
 *
 * Requires: OWNER | ORDER_MANAGER | MARKETING_MANAGER
 */

import type { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { db } from '../../../../../db/client.js';
import { products, productImages } from '../../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { addProductImageSchema } from '../../../../../products/validation.js';
import { writeAuditLog, getClientIp } from '../../../../../auth/audit.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  const id = String(req.params['id']);

  const parsed = addProductImageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
    return;
  }

  const { imageUrl, altText, isPrimary } = parsed.data;

  try {
    const existing = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.id, id))
      .limit(1);

    if (!existing[0]) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    // Determine sort order (append to end)
    const currentImages = await db
      .select({ sortOrder: productImages.sortOrder })
      .from(productImages)
      .where(eq(productImages.productId, id))
      .orderBy(productImages.sortOrder);

    const maxSort = currentImages.length > 0
      ? Math.max(...currentImages.map((i) => i.sortOrder))
      : -1;

    // If setting as primary, demote all others
    if (isPrimary) {
      await db
        .update(productImages)
        .set({ isPrimary: false })
        .where(eq(productImages.productId, id));
    }

    const imageId = randomUUID();
    await db.insert(productImages).values({
      id: imageId,
      productId: id,
      imageUrl,
      altText: altText ?? null,
      sortOrder: maxSort + 1,
      isPrimary: isPrimary ?? false,
    });

    writeAuditLog({
      actorId: req.user?.id ?? null,
      action: 'PRODUCT_IMAGE_ADDED',
      resource: 'product',
      resourceId: id,
      ipAddress: getClientIp(req),
      diff: { imageId, imageUrl, isPrimary },
    });

    res.status(201).json({ ok: true, imageId });
  } catch (err) {
    console.error('admin.products.images.post.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to add image' });
  }
}
