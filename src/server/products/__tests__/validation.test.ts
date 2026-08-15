/**
 * KNB Marketplace — Product Validation Schema Tests
 *
 * Covers:
 *   - productListQuerySchema: defaults, coercion, enum validation
 *   - sumundiSyncBatchSchema: required fields, batch limits, idempotency shape
 *   - createPromotionSchema: date ordering constraint
 *   - merchandisingUpdateSchema: partial updates, field limits
 */

import { describe, it, expect } from 'vitest';
import {
  productListQuerySchema,
  sumundiSyncBatchSchema,
  createPromotionSchema,
  merchandisingUpdateSchema,
} from '../validation.js';

// ── productListQuerySchema ────────────────────────────────────────────────────

describe('productListQuerySchema', () => {
  it('applies defaults for empty query', () => {
    const result = productListQuerySchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.page).toBe(1);
      expect(result.data.limit).toBe(20);
      expect(result.data.sort).toBe('newest');
    }
  });

  it('coerces string page and limit to numbers', () => {
    const result = productListQuerySchema.safeParse({ page: '3', limit: '50' });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.page).toBe(3);
      expect(result.data.limit).toBe(50);
    }
  });

  it('rejects invalid sort value', () => {
    const result = productListQuerySchema.safeParse({ sort: 'random' });
    expect(result.success).toBe(false);
  });

  it('accepts all valid sort values', () => {
    for (const sort of ['price_asc', 'price_desc', 'newest', 'featured']) {
      const result = productListQuerySchema.safeParse({ sort });
      expect(result.success).toBe(true);
    }
  });

  it('rejects limit > 100', () => {
    const result = productListQuerySchema.safeParse({ limit: '101' });
    expect(result.success).toBe(false);
  });

  it('rejects page < 1', () => {
    const result = productListQuerySchema.safeParse({ page: '0' });
    expect(result.success).toBe(false);
  });
});

// ── sumundiSyncBatchSchema ────────────────────────────────────────────────────

describe('sumundiSyncBatchSchema', () => {
  const validItem = {
    sumundi_product_id: 'SUM-001',
    sku: 'TEST-SKU-001',
    title: 'Test Product',
    base_price: 25.00,
    stock_quantity: 100,
  };

  it('accepts a valid single-item batch', () => {
    const result = sumundiSyncBatchSchema.safeParse({ items: [validItem] });
    expect(result.success).toBe(true);
  });

  it('accepts a batch with multiple items', () => {
    const items = Array.from({ length: 5 }, (_, i) => ({ ...validItem, sku: `SKU-${i}` }));
    const result = sumundiSyncBatchSchema.safeParse({ items });
    expect(result.success).toBe(true);
  });

  it('rejects empty items array', () => {
    const result = sumundiSyncBatchSchema.safeParse({ items: [] });
    expect(result.success).toBe(false);
  });

  it('rejects negative base_price', () => {
    const result = sumundiSyncBatchSchema.safeParse({ items: [{ ...validItem, base_price: -1 }] });
    expect(result.success).toBe(false);
  });

  it('accepts zero base_price (free product)', () => {
    const result = sumundiSyncBatchSchema.safeParse({ items: [{ ...validItem, base_price: 0 }] });
    expect(result.success).toBe(true);
  });

  it('accepts negative stock_quantity (oversold edge case)', () => {
    const result = sumundiSyncBatchSchema.safeParse({ items: [{ ...validItem, stock_quantity: -5 }] });
    expect(result.success).toBe(true);
  });

  it('rejects missing required fields', () => {
    const { sku: _sku, ...withoutSku } = validItem;
    const result = sumundiSyncBatchSchema.safeParse({ items: [withoutSku] });
    expect(result.success).toBe(false);
  });

  it('rejects batch over 500 items', () => {
    const items = Array.from({ length: 501 }, (_, i) => ({ ...validItem, sku: `SKU-${i}` }));
    const result = sumundiSyncBatchSchema.safeParse({ items });
    expect(result.success).toBe(false);
  });
});

// ── createPromotionSchema ─────────────────────────────────────────────────────

describe('createPromotionSchema', () => {
  const validPromo = {
    promotionalPrice: 35.00,
    startDate: '2026-08-15T00:00:00Z',
    endDate: '2026-08-22T00:00:00Z',
    isActive: true,
  };

  it('accepts a valid promotion', () => {
    const result = createPromotionSchema.safeParse(validPromo);
    expect(result.success).toBe(true);
  });

  it('rejects when endDate is before startDate', () => {
    const result = createPromotionSchema.safeParse({
      ...validPromo,
      startDate: '2026-08-22T00:00:00Z',
      endDate: '2026-08-15T00:00:00Z',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const endDateError = result.error.issues.find((i) => i.path.includes('endDate'));
      expect(endDateError).toBeDefined();
    }
  });

  it('rejects when endDate equals startDate', () => {
    const result = createPromotionSchema.safeParse({
      ...validPromo,
      startDate: '2026-08-15T00:00:00Z',
      endDate: '2026-08-15T00:00:00Z',
    });
    expect(result.success).toBe(false);
  });

  it('rejects non-positive promotional price', () => {
    const result = createPromotionSchema.safeParse({ ...validPromo, promotionalPrice: 0 });
    expect(result.success).toBe(false);
  });

  it('defaults isActive to true when omitted', () => {
    const { isActive: _ia, ...withoutActive } = validPromo;
    const result = createPromotionSchema.safeParse(withoutActive);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.isActive).toBe(true);
    }
  });
});

// ── merchandisingUpdateSchema ─────────────────────────────────────────────────

describe('merchandisingUpdateSchema', () => {
  it('accepts an empty object (all fields optional)', () => {
    const result = merchandisingUpdateSchema.safeParse({});
    expect(result.success).toBe(true);
  });

  it('accepts partial update with only isVisible', () => {
    const result = merchandisingUpdateSchema.safeParse({ isVisible: false });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.isVisible).toBe(false);
      expect(result.data.description).toBeUndefined();
    }
  });

  it('accepts full update', () => {
    const result = merchandisingUpdateSchema.safeParse({
      description: 'Rich product description',
      seoTitle: 'SEO Title',
      seoDescription: 'SEO description for search engines',
      categoryIds: ['550e8400-e29b-41d4-a716-446655440000'],
      isVisible: true,
      isFeatured: false,
    });
    expect(result.success).toBe(true);
  });

  it('rejects seoTitle over 255 chars', () => {
    const result = merchandisingUpdateSchema.safeParse({ seoTitle: 'x'.repeat(256) });
    expect(result.success).toBe(false);
  });

  it('rejects invalid UUID in categoryIds', () => {
    const result = merchandisingUpdateSchema.safeParse({ categoryIds: ['not-a-uuid'] });
    expect(result.success).toBe(false);
  });
});
