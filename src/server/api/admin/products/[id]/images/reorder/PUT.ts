/**
 * PUT /api/admin/products/:id/images/reorder
 *
 * Reorder product gallery images.
 * Body: { imageIds: string[] } — full ordered list of image IDs.
 * Sets sort_order = array index for each image.
 *
 * Requires: OWNER | ORDER_MANAGER | MARKETING_MANAGER
 */

import type { Request, Response } from 'express';
import { db } from '../../../../../../db/client.js';
import { products, productImages } from '../../../../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { reorderImagesSchema } from '../../../../../../products/validation.js';
import { writeAuditLog, getClientIp } from '../../../../../../auth/audit.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  const id = String(req.params['id']);

  const parsed = reorderImagesSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
    return;
  }

  const { imageIds } = parsed.data;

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

    // Update sort_order for each image in sequence
    for (let i = 0; i < imageIds.length; i++) {
      const imgId = imageIds[i];
      if (imgId) {
        await db
          .update(productImages)
          .set({ sortOrder: i })
          .where(and(eq(productImages.id, imgId), eq(productImages.productId, id)));
      }
    }

    writeAuditLog({
      actorId: req.user?.id ?? null,
      action: 'PRODUCT_IMAGES_REORDERED',
      resource: 'product',
      resourceId: id,
      ipAddress: getClientIp(req),
      diff: { imageIds },
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('admin.products.images.reorder.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to reorder images' });
  }
}
