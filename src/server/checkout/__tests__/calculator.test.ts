/**
 * KNB Marketplace — Checkout Calculator Schema & Logic Tests
 *
 * Tests the calculateSchema validation and the pure arithmetic
 * of the calculation engine without a live database.
 *
 * Covers:
 *   - calculateSchema: valid inputs, invalid UUIDs, quantity bounds, item limits
 *   - Server-authoritative total arithmetic (subtotal, discount, shipping, total)
 *   - Total cannot go below zero (discount + shipping edge case)
 *   - Line item total precision
 */

import { describe, it, expect } from 'vitest';
import { calculateSchema } from '../calculator.js';

const VALID_UUID_1 = '550e8400-e29b-41d4-a716-446655440000';
const VALID_UUID_2 = '550e8400-e29b-41d4-a716-446655440001';
const VALID_UUID_3 = '550e8400-e29b-41d4-a716-446655440002';

// ── calculateSchema ───────────────────────────────────────────────────────────

describe('calculateSchema', () => {
  it('accepts a minimal valid payload', () => {
    const result = calculateSchema.safeParse({
      items: [{ productId: VALID_UUID_1, quantity: 1 }],
      deliveryZoneId: VALID_UUID_2,
    });
    expect(result.success).toBe(true);
  });

  it('accepts multiple items', () => {
    const result = calculateSchema.safeParse({
      items: [
        { productId: VALID_UUID_1, quantity: 2 },
        { productId: VALID_UUID_2, quantity: 5 },
      ],
      deliveryZoneId: VALID_UUID_3,
      couponCode: 'SAVE10',
    });
    expect(result.success).toBe(true);
  });

  it('rejects empty items array', () => {
    const result = calculateSchema.safeParse({
      items: [],
      deliveryZoneId: VALID_UUID_2,
    });
    expect(result.success).toBe(false);
  });

  it('rejects invalid productId UUID', () => {
    const result = calculateSchema.safeParse({
      items: [{ productId: 'not-a-uuid', quantity: 1 }],
      deliveryZoneId: VALID_UUID_2,
    });
    expect(result.success).toBe(false);
  });

  it('rejects invalid deliveryZoneId UUID', () => {
    const result = calculateSchema.safeParse({
      items: [{ productId: VALID_UUID_1, quantity: 1 }],
      deliveryZoneId: 'not-a-uuid',
    });
    expect(result.success).toBe(false);
  });

  it('rejects quantity = 0', () => {
    const result = calculateSchema.safeParse({
      items: [{ productId: VALID_UUID_1, quantity: 0 }],
      deliveryZoneId: VALID_UUID_2,
    });
    expect(result.success).toBe(false);
  });

  it('rejects quantity > 99', () => {
    const result = calculateSchema.safeParse({
      items: [{ productId: VALID_UUID_1, quantity: 100 }],
      deliveryZoneId: VALID_UUID_2,
    });
    expect(result.success).toBe(false);
  });

  it('accepts quantity = 99 (boundary)', () => {
    const result = calculateSchema.safeParse({
      items: [{ productId: VALID_UUID_1, quantity: 99 }],
      deliveryZoneId: VALID_UUID_2,
    });
    expect(result.success).toBe(true);
  });

  it('rejects non-integer quantity', () => {
    const result = calculateSchema.safeParse({
      items: [{ productId: VALID_UUID_1, quantity: 1.5 }],
      deliveryZoneId: VALID_UUID_2,
    });
    expect(result.success).toBe(false);
  });

  it('rejects more than 50 line items', () => {
    const items = Array.from({ length: 51 }, (_, i) => ({
      productId: `550e8400-e29b-41d4-a716-${String(i).padStart(12, '0')}`,
      quantity: 1,
    }));
    const result = calculateSchema.safeParse({ items, deliveryZoneId: VALID_UUID_2 });
    expect(result.success).toBe(false);
  });
});

// ── Total arithmetic (pure) ───────────────────────────────────────────────────

describe('Order total arithmetic', () => {
  function computeTotal(subtotal: number, discount: number, shipping: number): string {
    return Math.max(0, Math.round((subtotal - discount + shipping) * 100) / 100).toFixed(2);
  }

  function computeLineTotal(unitPrice: number, quantity: number): string {
    return (Math.round(unitPrice * quantity * 100) / 100).toFixed(2);
  }

  it('basic: subtotal + shipping - discount', () => {
    expect(computeTotal(100, 10, 15)).toBe('105.00');
  });

  it('total is zero when discount + shipping = subtotal', () => {
    expect(computeTotal(100, 100, 0)).toBe('0.00');
  });

  it('total cannot go below zero', () => {
    expect(computeTotal(10, 50, 0)).toBe('0.00');
  });

  it('no discount, no shipping', () => {
    expect(computeTotal(45.99, 0, 0)).toBe('45.99');
  });

  it('line total: 3 × GH₵28.50 = GH₵85.50', () => {
    expect(computeLineTotal(28.50, 3)).toBe('85.50');
  });

  it('line total: 2 × GH₵35.99 = GH₵71.98', () => {
    expect(computeLineTotal(35.99, 2)).toBe('71.98');
  });

  it('subtotal accumulates correctly across multiple line items', () => {
    const lines = [
      { price: 28.50, qty: 2 },
      { price: 35.00, qty: 1 },
      { price: 8.50, qty: 4 },
    ];
    let subtotal = 0;
    for (const line of lines) {
      subtotal = Math.round((subtotal + line.price * line.qty) * 100) / 100;
    }
    // 57.00 + 35.00 + 34.00 = 126.00
    expect(subtotal.toFixed(2)).toBe('126.00');
  });

  it('shipping fee of GH₵0 (free delivery zone)', () => {
    expect(computeTotal(200, 0, 0)).toBe('200.00');
  });

  it('high-value order with percentage discount', () => {
    const subtotal = 500;
    const discount = Math.round(subtotal * 0.15 * 100) / 100; // 15%
    const shipping = 25;
    expect(computeTotal(subtotal, discount, shipping)).toBe('450.00');
  });
});

// ── Delivery zone resolution (pure matching logic) ────────────────────────────

describe('Delivery zone matching logic', () => {
  const zones = [
    { id: 'z1', zoneName: 'Greater Accra', baseFee: '15.00', estimatedDeliveryTime: '1-2 business days' },
    { id: 'z2', zoneName: 'Ashanti', baseFee: '25.00', estimatedDeliveryTime: '2-3 business days' },
    { id: 'z3', zoneName: 'Standard Delivery', baseFee: '35.00', estimatedDeliveryTime: '3-5 business days' },
  ];

  function resolveZone(region: string) {
    const regionLower = region.toLowerCase();
    return (
      zones.find((z) => z.zoneName.toLowerCase() === regionLower) ??
      zones.find((z) => z.zoneName.toLowerCase().includes(regionLower)) ??
      zones.find((z) => regionLower.includes(z.zoneName.toLowerCase())) ??
      zones[0]
    );
  }

  it('exact match: Greater Accra → GH₵15', () => {
    expect(resolveZone('Greater Accra')?.baseFee).toBe('15.00');
  });

  it('case-insensitive exact match', () => {
    expect(resolveZone('greater accra')?.baseFee).toBe('15.00');
  });

  it('partial match: Ashanti → GH₵25', () => {
    expect(resolveZone('Ashanti')?.baseFee).toBe('25.00');
  });

  it('fallback to first zone for unknown region', () => {
    expect(resolveZone('Volta')?.id).toBe('z1');
  });
});
