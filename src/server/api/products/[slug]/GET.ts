/**
 * GET /api/products/:slug
 *
 * Returns full product detail: description, ordered gallery images,
 * category breadcrumbs, SEO tags, resolved price, and stock status badge.
 * Only returns products where is_visible = true.
 */

import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import {
  products,
  categories,
  productCategories,
  productImages,
  productPromotions,
  cachedInventory,
} from '../../../db/schema.js';
import { eq, and, asc } from 'drizzle-orm';
import { resolvePrice, resolveStockStatus, stockStatusLabel } from '../../../products/pricing.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  const slug = String(req.params['slug']);

  try {
    // ── Fetch product ────────────────────────────────────────────────────────
    const rows = await db
      .select()
      .from(products)
      .where(and(eq(products.slug, slug), eq(products.isVisible, true), eq(products.status, 'ACTIVE')))
      .limit(1);

    if (!rows[0]) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    const product = rows[0];

    // ── Fetch gallery images (ordered) ───────────────────────────────────────
    const images = await db
      .select({
        id: productImages.id,
        imageUrl: productImages.imageUrl,
        altText: productImages.altText,
        sortOrder: productImages.sortOrder,
        isPrimary: productImages.isPrimary,
      })
      .from(productImages)
      .where(eq(productImages.productId, product.id))
      .orderBy(asc(productImages.sortOrder));

    // ── Fetch category breadcrumbs ───────────────────────────────────────────
    const catLinks = await db
      .select({ categoryId: productCategories.categoryId })
      .from(productCategories)
      .where(eq(productCategories.productId, product.id));

    const catIds = catLinks.map((c) => c.categoryId);
    let breadcrumbs: { id: string; slug: string; name: string }[] = [];
    if (catIds.length > 0) {
      const catRows = await db
        .select({ id: categories.id, slug: categories.slug, name: categories.name })
        .from(categories)
        .where(eq(categories.isActive, true));
      breadcrumbs = catRows.filter((c) => catIds.includes(c.id));
    }

    // ── Fetch active promotions ──────────────────────────────────────────────
    const now = new Date();
    const promos = await db
      .select({
        promotionalPrice: productPromotions.promotionalPrice,
        startDate: productPromotions.startDate,
        endDate: productPromotions.endDate,
        isActive: productPromotions.isActive,
      })
      .from(productPromotions)
      .where(and(eq(productPromotions.productId, product.id), eq(productPromotions.isActive, true)));

    // ── Fetch inventory cache ────────────────────────────────────────────────
    const invRows = await db
      .select({ cachedQuantity: cachedInventory.cachedQuantity, lowStockThreshold: cachedInventory.lowStockThreshold, lastSyncedAt: cachedInventory.lastSyncedAt })
      .from(cachedInventory)
      .where(eq(cachedInventory.sku, product.sku))
      .limit(1);
    const inv = invRows[0] ?? null;

    // ── Resolve price & stock ────────────────────────────────────────────────
    const price = resolvePrice(product.basePriceCache, product.currencyCode, promos, now);
    const stockStatus = resolveStockStatus(inv?.cachedQuantity ?? null, inv?.lowStockThreshold ?? 5);

    res.json({
      product: {
        id: product.id,
        sku: product.sku,
        slug: product.slug,
        title: product.title,
        brand: product.brand ?? null,
        description: product.description ?? null,
        seo: {
          title: product.seoTitle ?? product.title,
          description: product.seoDescription ?? null,
        },
        isFeatured: product.isFeatured,
        images: images.map((img) => ({
          id: img.id,
          url: img.imageUrl,
          alt: img.altText ?? product.title,
          isPrimary: img.isPrimary,
          sortOrder: img.sortOrder,
        })),
        categories: breadcrumbs,
        price,
        stock: {
          status: stockStatus,
          label: stockStatusLabel(stockStatus),
          lastSyncedAt: inv?.lastSyncedAt ?? null,
        },
      },
    });
  } catch (err) {
    console.error('api.products.slug.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to fetch product' });
  }
}
