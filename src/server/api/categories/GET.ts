/**
 * GET /api/categories
 *
 * Returns all active categories with slug, name, image URL, and active product count.
 * Public endpoint — no authentication required.
 */

import type { Request, Response } from 'express';
import { db } from '../../db/client.js';
import { categories, products, productCategories } from '../../db/schema.js';
import { eq, and, count } from 'drizzle-orm';

export default async function handler(_req: Request, res: Response): Promise<void> {
  try {
    // Fetch active categories ordered by sort_order
    const cats = await db
      .select({
        id: categories.id,
        slug: categories.slug,
        name: categories.name,
        imageUrl: categories.imageUrl,
        sortOrder: categories.sortOrder,
      })
      .from(categories)
      .where(eq(categories.isActive, true))
      .orderBy(categories.sortOrder, categories.name);

    // Count active, visible products per category
    const productCounts = await db
      .select({
        categoryId: productCategories.categoryId,
        count: count(productCategories.productId),
      })
      .from(productCategories)
      .innerJoin(
        products,
        and(
          eq(productCategories.productId, products.id),
          eq(products.isVisible, true),
          eq(products.status, 'ACTIVE')
        )
      )
      .groupBy(productCategories.categoryId);

    const countMap = new Map(productCounts.map((r) => [r.categoryId, Number(r.count)]));

    const result = cats.map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      imageUrl: c.imageUrl ?? null,
      productCount: countMap.get(c.id) ?? 0,
    }));

    res.json({ categories: result });
  } catch (err) {
    console.error('api.categories.get.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to fetch categories' });
  }
}
