/**
 * KNB Marketplace — Product & Merchandising Validation Schemas (Zod)
 */

import { z } from 'zod';

// ── Public query params ───────────────────────────────────────────────────────

export const productListQuerySchema = z.object({
  category: z.string().optional(),
  search: z.string().max(200).optional(),
  sort: z.enum(['price_asc', 'price_desc', 'newest', 'featured']).optional().default('newest'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

export type ProductListQuery = z.infer<typeof productListQuerySchema>;

// ── Sumundi sync-batch ────────────────────────────────────────────────────────

export const sumundiSyncItemSchema = z.object({
  sumundi_product_id: z.string().min(1).max(64),
  sku: z.string().min(1).max(64),
  title: z.string().min(1).max(255),
  base_price: z.number().nonnegative(),
  stock_quantity: z.number().int(),
});

export const sumundiSyncBatchSchema = z.object({
  items: z.array(sumundiSyncItemSchema).min(1).max(500),
});

export type SumundiSyncItem = z.infer<typeof sumundiSyncItemSchema>;
export type SumundiSyncBatch = z.infer<typeof sumundiSyncBatchSchema>;

// ── Sumundi webhook ───────────────────────────────────────────────────────────

export const sumundiWebhookSchema = z.object({
  event: z.string().min(1),
  sku: z.string().min(1).max(64).optional(),
  sumundi_product_id: z.string().max(64).optional(),
  stock_quantity: z.number().int().optional(),
  base_price: z.number().nonnegative().optional(),
  timestamp: z.string().optional(),
});

export type SumundiWebhook = z.infer<typeof sumundiWebhookSchema>;

// ── Admin merchandising ───────────────────────────────────────────────────────

export const merchandisingUpdateSchema = z.object({
  description: z.string().max(10000).optional(),
  seoTitle: z.string().max(255).optional(),
  seoDescription: z.string().max(512).optional(),
  categoryIds: z.array(z.string().uuid()).optional(),
  isVisible: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
});

export type MerchandisingUpdate = z.infer<typeof merchandisingUpdateSchema>;

// ── Admin image management ────────────────────────────────────────────────────

export const addProductImageSchema = z.object({
  imageUrl: z.string().url().max(512),
  altText: z.string().max(255).optional(),
  isPrimary: z.boolean().optional().default(false),
});

export type AddProductImage = z.infer<typeof addProductImageSchema>;

export const reorderImagesSchema = z.object({
  /** Array of image IDs in the desired display order */
  imageIds: z.array(z.string().uuid()).min(1),
});

export type ReorderImages = z.infer<typeof reorderImagesSchema>;

// ── Admin promotions ──────────────────────────────────────────────────────────

export const createPromotionSchema = z
  .object({
    promotionalPrice: z.number().positive(),
    startDate: z.string().datetime({ offset: true }),
    endDate: z.string().datetime({ offset: true }),
    isActive: z.boolean().optional().default(true),
  })
  .refine((d) => new Date(d.endDate) > new Date(d.startDate), {
    message: 'endDate must be after startDate',
    path: ['endDate'],
  });

export type CreatePromotion = z.infer<typeof createPromotionSchema>;
