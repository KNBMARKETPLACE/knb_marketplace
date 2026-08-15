/**
 * KNB Marketplace — Checkout Calculation Engine
 *
 * Server-authoritative order total computation.
 *
 * CRITICAL RULE: The client NEVER submits prices or totals.
 * All prices are fetched fresh from the database for every calculation.
 *
 * Calculation flow:
 *   1. Fetch each product's active price (promotional or base_price_cache)
 *   2. Compute line item totals
 *   3. Sum subtotal
 *   4. Resolve shipping fee from delivery zone
 *   5. Validate and apply coupon discount (if provided)
 *   6. Return authoritative breakdown
 *
 * All monetary values are returned as strings (2 dp) to avoid JSON float drift.
 */

import { z } from 'zod';
import { db } from '../db/client.js';
import { products, productPromotions, deliveryZones } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { resolvePrice } from '../products/pricing.js';
import { validateCoupon } from './coupon.js';

// ── Input schema ──────────────────────────────────────────────────────────────

export const calculateSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().uuid('productId must be a valid UUID'),
        quantity: z.number().int().min(1, 'Quantity must be at least 1').max(99),
      })
    )
    .min(1, 'Cart must contain at least one item')
    .max(50, 'Cart cannot exceed 50 line items'),
  deliveryZoneId: z.string().uuid('deliveryZoneId must be a valid UUID'),
  couponCode: z.string().optional(),
});

export type CalculateInput = z.infer<typeof calculateSchema>;

// ── Result types ──────────────────────────────────────────────────────────────

export interface LineItemResult {
  productId: string;
  sku: string;
  title: string;
  unitPrice: string;
  regularPrice: string | null;
  isOnSale: boolean;
  quantity: number;
  lineTotal: string;
  currencyCode: string;
}

export interface CalculationResult {
  subtotal: string;
  discount: string;
  coupon: { code: string; description: string } | null;
  shippingFee: string;
  total: string;
  currency: 'GHS';
  lineItems: LineItemResult[];
  deliveryZone: {
    id: string;
    zoneName: string;
    estimatedDeliveryTime: string | null;
  };
}

export type CalculationOutcome =
  | { ok: true; result: CalculationResult }
  | { ok: false; error: string; code: 'PRODUCT_NOT_FOUND' | 'PRODUCT_UNAVAILABLE' | 'ZONE_NOT_FOUND' | 'COUPON_INVALID' | 'VALIDATION_ERROR' };

// ── Engine ────────────────────────────────────────────────────────────────────

/**
 * Compute a server-authoritative order total.
 *
 * @param input   - Validated CalculateInput
 * @param userId  - Authenticated user ID (null for guest)
 * @param now     - Injection point for deterministic testing
 */
export async function calculateOrder(
  input: CalculateInput,
  userId: string | null,
  now: Date = new Date()
): Promise<CalculationOutcome> {

  // ── 1. Resolve delivery zone ───────────────────────────────────────────────
  const zoneRows = await db
    .select({
      id: deliveryZones.id,
      zoneName: deliveryZones.zoneName,
      baseFee: deliveryZones.baseFee,
      estimatedDeliveryTime: deliveryZones.estimatedDeliveryTime,
      isActive: deliveryZones.isActive,
    })
    .from(deliveryZones)
    .where(eq(deliveryZones.id, input.deliveryZoneId))
    .limit(1);

  const zone = zoneRows[0];
  if (!zone) {
    return { ok: false, error: 'Delivery zone not found', code: 'ZONE_NOT_FOUND' };
  }
  if (!zone.isActive) {
    return { ok: false, error: 'Selected delivery zone is no longer available', code: 'ZONE_NOT_FOUND' };
  }

  // ── 2. Resolve each line item price from DB ────────────────────────────────
  const lineItems: LineItemResult[] = [];
  let subtotalNum = 0;

  for (const item of input.items) {
    // Fetch product
    const productRows = await db
      .select({
        id: products.id,
        sku: products.sku,
        title: products.title,
        basePriceCache: products.basePriceCache,
        currencyCode: products.currencyCode,
        isVisible: products.isVisible,
        status: products.status,
      })
      .from(products)
      .where(eq(products.id, item.productId))
      .limit(1);

    const product = productRows[0];
    if (!product) {
      return {
        ok: false,
        error: `Product not found: ${item.productId}`,
        code: 'PRODUCT_NOT_FOUND',
      };
    }
    if (!product.isVisible || product.status !== 'ACTIVE') {
      return {
        ok: false,
        error: `Product is not available: ${product.title}`,
        code: 'PRODUCT_UNAVAILABLE',
      };
    }

    // Fetch active promotions for this product
    const promos = await db
      .select({
        promotionalPrice: productPromotions.promotionalPrice,
        startDate: productPromotions.startDate,
        endDate: productPromotions.endDate,
        isActive: productPromotions.isActive,
      })
      .from(productPromotions)
      .where(and(eq(productPromotions.productId, product.id), eq(productPromotions.isActive, true)));

    // Resolve authoritative price
    const price = resolvePrice(product.basePriceCache, product.currencyCode, promos, now);
    const unitPriceNum = parseFloat(price.currentPrice);
    const lineTotalNum = Math.round(unitPriceNum * item.quantity * 100) / 100;
    subtotalNum = Math.round((subtotalNum + lineTotalNum) * 100) / 100;

    lineItems.push({
      productId: product.id,
      sku: product.sku,
      title: product.title,
      unitPrice: price.currentPrice,
      regularPrice: price.regularPrice,
      isOnSale: price.isOnSale,
      quantity: item.quantity,
      lineTotal: lineTotalNum.toFixed(2),
      currencyCode: price.currencyCode,
    });
  }

  // ── 3. Validate coupon ─────────────────────────────────────────────────────
  let discountNum = 0;
  let couponResult: { code: string; description: string } | null = null;

  if (input.couponCode) {
    const validation = await validateCoupon(input.couponCode, subtotalNum, userId, now);
    if (!validation.valid) {
      return { ok: false, error: validation.reason, code: 'COUPON_INVALID' };
    }
    discountNum = parseFloat(validation.discountAmount);
    couponResult = { code: validation.code, description: validation.description };
  }

  // ── 4. Compute final total ─────────────────────────────────────────────────
  const shippingFeeNum = parseFloat(zone.baseFee);
  const totalNum = Math.max(0, Math.round((subtotalNum - discountNum + shippingFeeNum) * 100) / 100);

  return {
    ok: true,
    result: {
      subtotal: subtotalNum.toFixed(2),
      discount: discountNum.toFixed(2),
      coupon: couponResult,
      shippingFee: shippingFeeNum.toFixed(2),
      total: totalNum.toFixed(2),
      currency: 'GHS',
      lineItems,
      deliveryZone: {
        id: zone.id,
        zoneName: zone.zoneName,
        estimatedDeliveryTime: zone.estimatedDeliveryTime ?? null,
      },
    },
  };
}
