/**
 * GET /api/products
 *
 * Paginated product listing with optional category, search, and sort filters.
 * Only returns products where is_visible = true and status = ACTIVE.
 * Resolves promotional pricing and inventory badge for each product.
 *
 * Query params:
 *   category  — category slug
 *   search    — full-text search term (title / brand)
 *   sort      — price_asc | price_desc | newest | featured
 *   page      — page number (default 1)
 *   limit     — items per page (default 20, max 100)
 */

import type { Request, Response } from 'express';
import { db } from '../../db/client.js';
import {
  products,
  categories,
  productCategories,
  productImages,
  productPromotions,
  cachedInventory,
} from '../../db/schema.js';
import { eq, and, inArray, asc, desc, sql } from 'drizzle-orm';
import { productListQuerySchema } from '../../products/validation.js';
import { resolvePrice, resolveStockStatus, stockStatusLabel } from '../../products/pricing.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  const parsed = productListQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid query parameters', details: parsed.error.flatten() });
    return;
  }

  const { category, search, sort, page, limit } = parsed.data;
  const offset = (page - 1) * limit;

  try {
    // ── Build base WHERE conditions ──────────────────────────────────────────
    const conditions = [
      eq(products.isVisible, true),
      eq(products.status, 'ACTIVE'),
    ];

    if (search) {
      conditions.push(
        sql`(${products.title} LIKE ${`%${search}%`} OR ${products.brand} LIKE ${`%${search}%`})`
      );
    }

    // ── Category filter: resolve category ID from slug ───────────────────────
    let categoryId: string | undefined;
    if (category) {
      const catRow = await db
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.slug, category), eq(categories.isActive, true)))
        .limit(1);
      if (!catRow[0]) {
        res.json({ products: [], pagination: { page, limit, total: 0, totalPages: 0 } });
        return;
      }
      categoryId = catRow[0].id;
    }

    // ── Fetch product IDs in category (if filtered) ──────────────────────────
    let productIdFilter: string[] | undefined;
    if (categoryId) {
      const pcRows = await db
        .select({ productId: productCategories.productId })
        .from(productCategories)
        .where(eq(productCategories.categoryId, categoryId));
      productIdFilter = pcRows.map((r) => r.productId);
      if (productIdFilter.length === 0) {
        res.json({ products: [], pagination: { page, limit, total: 0, totalPages: 0 } });
        return;
      }
      conditions.push(inArray(products.id, productIdFilter));
    }

    // ── Sort order ───────────────────────────────────────────────────────────
    const orderBy =
      sort === 'price_asc'  ? [asc(products.basePriceCache)]  :
      sort === 'price_desc' ? [desc(products.basePriceCache)] :
      sort === 'featured'   ? [desc(products.isFeatured), desc(products.createdAt)] :
      /* newest */            [desc(products.createdAt)];

    // ── Count total matching products ────────────────────────────────────────
    const [{ total }] = await db
      .select({ total: sql<number>`COUNT(*)` })
      .from(products)
      .where(and(...conditions));

    // ── Fetch page of products ───────────────────────────────────────────────
    const rows = await db
      .select({
        id: products.id,
        slug: products.slug,
        title: products.title,
        brand: products.brand,
        basePriceCache: products.basePriceCache,
        currencyCode: products.currencyCode,
        isFeatured: products.isFeatured,
        sku: products.sku,
        createdAt: products.createdAt,
      })
      .from(products)
      .where(and(...conditions))
      .orderBy(...orderBy)
      .limit(limit)
      .offset(offset);

    if (rows.length === 0) {
      res.json({ products: [], pagination: { page, limit, total: Number(total), totalPages: Math.ceil(Number(total) / limit) } });
      return;
    }

    const productIds = rows.map((r) => r.id);
    const skus = rows.map((r) => r.sku);

    // ── Fetch primary images ─────────────────────────────────────────────────
    const images = await db
      .select({ productId: productImages.productId, imageUrl: productImages.imageUrl, altText: productImages.altText })
      .from(productImages)
      .where(and(inArray(productImages.productId, productIds), eq(productImages.isPrimary, true)));
    const imageMap = new Map(images.map((i) => [i.productId, i]));

    // ── Fetch active promotions ──────────────────────────────────────────────
    const now = new Date();
    const promos = await db
      .select({
        productId: productPromotions.productId,
        promotionalPrice: productPromotions.promotionalPrice,
        startDate: productPromotions.startDate,
        endDate: productPromotions.endDate,
        isActive: productPromotions.isActive,
      })
      .from(productPromotions)
      .where(
        and(
          inArray(productPromotions.productId, productIds),
          eq(productPromotions.isActive, true)
        )
      );
    const promoMap = new Map<string, typeof promos>();
    for (const p of promos) {
      const list = promoMap.get(p.productId) ?? [];
      list.push(p);
      promoMap.set(p.productId, list);
    }

    // ── Fetch inventory cache ────────────────────────────────────────────────
    const inventory = await db
      .select({ sku: cachedInventory.sku, cachedQuantity: cachedInventory.cachedQuantity, lowStockThreshold: cachedInventory.lowStockThreshold })
      .from(cachedInventory)
      .where(inArray(cachedInventory.sku, skus));
    const inventoryMap = new Map(inventory.map((i) => [i.sku, i]));

    // ── Assemble response ────────────────────────────────────────────────────
    const result = rows.map((p) => {
      const promoList = (promoMap.get(p.id) ?? []).map((pr) => ({
        promotionalPrice: pr.promotionalPrice,
        startDate: pr.startDate,
        endDate: pr.endDate,
        isActive: pr.isActive,
      }));
      const price = resolvePrice(p.basePriceCache, p.currencyCode, promoList, now);
      const inv = inventoryMap.get(p.sku);
      const stockStatus = resolveStockStatus(inv?.cachedQuantity ?? null, inv?.lowStockThreshold ?? 5);
      const img = imageMap.get(p.id);

      return {
        id: p.id,
        slug: p.slug,
        title: p.title,
        brand: p.brand ?? null,
        isFeatured: p.isFeatured,
        image: img ? { url: img.imageUrl, alt: img.altText ?? p.title } : null,
        price,
        stock: { status: stockStatus, label: stockStatusLabel(stockStatus) },
      };
    });

    res.json({
      products: result,
      pagination: {
        page,
        limit,
        total: Number(total),
        totalPages: Math.ceil(Number(total) / limit),
      },
    });
  } catch (err) {
    console.error('api.products.list.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to fetch products' });
  }
}
