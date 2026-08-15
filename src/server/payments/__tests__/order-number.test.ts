/**
 * Order Number & Idempotency Key Tests
 *
 * Covers:
 *   1. generateOrderNumber — format, date encoding, uniqueness
 *   2. generateIdempotencyKey — length, hex, uniqueness
 */

import { describe, it, expect } from 'vitest';
import { generateOrderNumber, generateIdempotencyKey } from '../../orders/order-number.js';

describe('generateOrderNumber', () => {
  it('matches the KNB-YYYYMMDD-NNNNNN format', () => {
    const num = generateOrderNumber();
    expect(num).toMatch(/^KNB-\d{8}-\d{6}$/);
  });

  it('encodes the correct UTC date', () => {
    const date = new Date('2026-08-15T10:30:00.000Z');
    const num = generateOrderNumber(date);
    expect(num).toMatch(/^KNB-20260815-/);
  });

  it('encodes midnight UTC correctly', () => {
    const date = new Date('2026-01-01T00:00:00.000Z');
    const num = generateOrderNumber(date);
    expect(num).toMatch(/^KNB-20260101-/);
  });

  it('encodes end-of-year UTC correctly', () => {
    const date = new Date('2026-12-31T23:59:59.999Z');
    const num = generateOrderNumber(date);
    expect(num).toMatch(/^KNB-20261231-/);
  });

  it('produces a 6-digit sequence segment', () => {
    const num = generateOrderNumber();
    const parts = num.split('-');
    expect(parts[2]).toHaveLength(6);
    expect(parts[2]).toMatch(/^\d{6}$/);
  });

  it('generates different numbers on successive calls', () => {
    const numbers = new Set(
      Array.from({ length: 20 }, () => generateOrderNumber())
    );
    // Random component gives high uniqueness; allow for rare same-ms collisions
    // by asserting at least 15 of 20 are distinct (in practice all 20 are)
    expect(numbers.size).toBeGreaterThanOrEqual(15);
  });

  it('has exactly 3 hyphen-separated parts', () => {
    const parts = generateOrderNumber().split('-');
    expect(parts).toHaveLength(3);
  });
});

describe('generateIdempotencyKey', () => {
  it('returns a 32-character hex string', () => {
    const key = generateIdempotencyKey();
    expect(key).toHaveLength(32);
    expect(key).toMatch(/^[0-9a-f]{32}$/);
  });

  it('generates unique keys on each call', () => {
    const keys = new Set(
      Array.from({ length: 50 }, () => generateIdempotencyKey())
    );
    expect(keys.size).toBe(50);
  });

  it('never returns an empty string', () => {
    for (let i = 0; i < 10; i++) {
      expect(generateIdempotencyKey()).not.toBe('');
    }
  });
});
