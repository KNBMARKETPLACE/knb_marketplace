/**
 * KNB Marketplace — Pricing Engine & Inventory Badge Tests
 *
 * Covers:
 *   - Promotional price precedence (active vs expired vs inactive)
 *   - Multiple overlapping promotions (first active wins)
 *   - Base price fallback when no promotion
 *   - Null base price edge case
 *   - Inventory badge thresholds (IN_STOCK / LOW_STOCK / OUT_OF_STOCK / UNKNOWN)
 *   - Custom low-stock threshold
 */

import { describe, it, expect } from 'vitest';
import { resolvePrice, resolveStockStatus, stockStatusLabel } from '../pricing.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

const NOW = new Date('2026-08-15T12:00:00Z');
const PAST = new Date('2026-08-10T00:00:00Z');
const FUTURE = new Date('2026-08-20T00:00:00Z');
const FAR_FUTURE = new Date('2026-08-25T00:00:00Z');

function makePromo(opts: {
  promotionalPrice: string;
  startDate: Date;
  endDate: Date;
  isActive?: boolean;
}) {
  return {
    promotionalPrice: opts.promotionalPrice,
    startDate: opts.startDate,
    endDate: opts.endDate,
    isActive: opts.isActive ?? true,
  };
}

// ── resolvePrice ──────────────────────────────────────────────────────────────

describe('resolvePrice', () => {
  it('returns base price when no promotions', () => {
    const result = resolvePrice('45.00', 'GHS', [], NOW);
    expect(result.currentPrice).toBe('45.00');
    expect(result.regularPrice).toBeNull();
    expect(result.isOnSale).toBe(false);
    expect(result.currencyCode).toBe('GHS');
  });

  it('returns promotional price when active promotion exists', () => {
    const promo = makePromo({ promotionalPrice: '35.00', startDate: PAST, endDate: FUTURE });
    const result = resolvePrice('45.00', 'GHS', [promo], NOW);
    expect(result.currentPrice).toBe('35.00');
    expect(result.regularPrice).toBe('45.00');
    expect(result.isOnSale).toBe(true);
  });

  it('falls back to base price when promotion is expired', () => {
    const promo = makePromo({ promotionalPrice: '35.00', startDate: PAST, endDate: PAST });
    const result = resolvePrice('45.00', 'GHS', [promo], NOW);
    expect(result.currentPrice).toBe('45.00');
    expect(result.isOnSale).toBe(false);
  });

  it('falls back to base price when promotion has not started yet', () => {
    const promo = makePromo({ promotionalPrice: '35.00', startDate: FUTURE, endDate: FAR_FUTURE });
    const result = resolvePrice('45.00', 'GHS', [promo], NOW);
    expect(result.currentPrice).toBe('45.00');
    expect(result.isOnSale).toBe(false);
  });

  it('falls back to base price when promotion is_active = false', () => {
    const promo = makePromo({ promotionalPrice: '35.00', startDate: PAST, endDate: FUTURE, isActive: false });
    const result = resolvePrice('45.00', 'GHS', [promo], NOW);
    expect(result.currentPrice).toBe('45.00');
    expect(result.isOnSale).toBe(false);
  });

  it('picks the first active promotion when multiple exist', () => {
    const promos = [
      makePromo({ promotionalPrice: '30.00', startDate: PAST, endDate: FUTURE }),
      makePromo({ promotionalPrice: '25.00', startDate: PAST, endDate: FUTURE }),
    ];
    const result = resolvePrice('45.00', 'GHS', promos, NOW);
    expect(result.currentPrice).toBe('30.00');
    expect(result.isOnSale).toBe(true);
  });

  it('handles null base price gracefully', () => {
    const result = resolvePrice(null, 'GHS', [], NOW);
    expect(result.currentPrice).toBe('0.00');
    expect(result.isOnSale).toBe(false);
  });

  it('returns promotional price even when base price is null', () => {
    const promo = makePromo({ promotionalPrice: '10.00', startDate: PAST, endDate: FUTURE });
    const result = resolvePrice(null, 'GHS', [promo], NOW);
    expect(result.currentPrice).toBe('10.00');
    expect(result.regularPrice).toBe('0.00');
    expect(result.isOnSale).toBe(true);
  });

  it('preserves currency code in result', () => {
    const result = resolvePrice('100.00', 'USD', [], NOW);
    expect(result.currencyCode).toBe('USD');
  });

  it('promotion exactly at start boundary is active', () => {
    const promo = makePromo({ promotionalPrice: '35.00', startDate: NOW, endDate: FUTURE });
    const result = resolvePrice('45.00', 'GHS', [promo], NOW);
    expect(result.isOnSale).toBe(true);
  });

  it('promotion exactly at end boundary is active', () => {
    const promo = makePromo({ promotionalPrice: '35.00', startDate: PAST, endDate: NOW });
    const result = resolvePrice('45.00', 'GHS', [promo], NOW);
    expect(result.isOnSale).toBe(true);
  });
});

// ── resolveStockStatus ────────────────────────────────────────────────────────

describe('resolveStockStatus', () => {
  it('returns IN_STOCK when quantity > 5', () => {
    expect(resolveStockStatus(100)).toBe('IN_STOCK');
    expect(resolveStockStatus(6)).toBe('IN_STOCK');
  });

  it('returns LOW_STOCK when quantity is 1–5', () => {
    expect(resolveStockStatus(5)).toBe('LOW_STOCK');
    expect(resolveStockStatus(3)).toBe('LOW_STOCK');
    expect(resolveStockStatus(1)).toBe('LOW_STOCK');
  });

  it('returns OUT_OF_STOCK when quantity is 0', () => {
    expect(resolveStockStatus(0)).toBe('OUT_OF_STOCK');
  });

  it('returns OUT_OF_STOCK when quantity is negative', () => {
    expect(resolveStockStatus(-1)).toBe('OUT_OF_STOCK');
    expect(resolveStockStatus(-100)).toBe('OUT_OF_STOCK');
  });

  it('returns UNKNOWN when quantity is null', () => {
    expect(resolveStockStatus(null)).toBe('UNKNOWN');
  });

  it('returns UNKNOWN when quantity is undefined', () => {
    expect(resolveStockStatus(undefined)).toBe('UNKNOWN');
  });

  it('respects custom low-stock threshold', () => {
    expect(resolveStockStatus(10, 10)).toBe('LOW_STOCK');
    expect(resolveStockStatus(11, 10)).toBe('IN_STOCK');
    expect(resolveStockStatus(1, 1)).toBe('LOW_STOCK');
    expect(resolveStockStatus(2, 1)).toBe('IN_STOCK');
  });
});

// ── stockStatusLabel ──────────────────────────────────────────────────────────

describe('stockStatusLabel', () => {
  it('returns correct labels', () => {
    expect(stockStatusLabel('IN_STOCK')).toBe('In Stock');
    expect(stockStatusLabel('LOW_STOCK')).toBe('Low Stock');
    expect(stockStatusLabel('OUT_OF_STOCK')).toBe('Out of Stock');
    expect(stockStatusLabel('UNKNOWN')).toBe('In Stock'); // defaults to available
  });
});
