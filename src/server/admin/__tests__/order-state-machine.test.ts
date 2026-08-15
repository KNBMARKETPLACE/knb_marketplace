/**
 * Unit tests for the admin order state machine.
 */

import { describe, it, expect } from 'vitest';
import { canTransition, getAllowedTransitions, REFUNDABLE_STATUSES } from '../order-state-machine.js';

describe('canTransition', () => {
  // Valid admin transitions
  it('allows CONFIRMED → PROCESSING', () => {
    expect(canTransition('CONFIRMED', 'PROCESSING')).toBe(true);
  });

  it('allows CONFIRMED → CANCELLED', () => {
    expect(canTransition('CONFIRMED', 'CANCELLED')).toBe(true);
  });

  it('allows PROCESSING → SHIPPED', () => {
    expect(canTransition('PROCESSING', 'SHIPPED')).toBe(true);
  });

  it('allows PROCESSING → CANCELLED', () => {
    expect(canTransition('PROCESSING', 'CANCELLED')).toBe(true);
  });

  it('allows SHIPPED → DELIVERED', () => {
    expect(canTransition('SHIPPED', 'DELIVERED')).toBe(true);
  });

  it('allows SHIPPED → CANCELLED', () => {
    expect(canTransition('SHIPPED', 'CANCELLED')).toBe(true);
  });

  it('allows FULFILLMENT_REVIEW → PROCESSING', () => {
    expect(canTransition('FULFILLMENT_REVIEW', 'PROCESSING')).toBe(true);
  });

  it('allows FULFILLMENT_REVIEW → CANCELLED', () => {
    expect(canTransition('FULFILLMENT_REVIEW', 'CANCELLED')).toBe(true);
  });

  // Invalid / blocked transitions
  it('blocks DELIVERED → CONFIRMED (terminal state)', () => {
    expect(canTransition('DELIVERED', 'CONFIRMED')).toBe(false);
  });

  it('blocks REFUNDED → DELIVERED (terminal state)', () => {
    expect(canTransition('REFUNDED', 'DELIVERED')).toBe(false);
  });

  it('blocks CANCELLED → PROCESSING (terminal state)', () => {
    expect(canTransition('CANCELLED', 'PROCESSING')).toBe(false);
  });

  it('blocks AWAITING_PAYMENT → DELIVERED (skipping states)', () => {
    expect(canTransition('AWAITING_PAYMENT', 'DELIVERED')).toBe(false);
  });

  it('blocks CONFIRMED → DELIVERED (skipping PROCESSING + SHIPPED)', () => {
    expect(canTransition('CONFIRMED', 'DELIVERED')).toBe(false);
  });

  it('returns false for unknown status', () => {
    expect(canTransition('UNKNOWN_STATUS', 'CONFIRMED')).toBe(false);
  });
});

describe('getAllowedTransitions', () => {
  it('returns correct transitions for CONFIRMED', () => {
    const allowed = getAllowedTransitions('CONFIRMED');
    expect(allowed).toContain('PROCESSING');
    expect(allowed).toContain('CANCELLED');
    expect(allowed).not.toContain('DELIVERED');
  });

  it('returns empty array for terminal DELIVERED', () => {
    expect(getAllowedTransitions('DELIVERED')).toHaveLength(0);
  });

  it('returns empty array for terminal REFUNDED', () => {
    expect(getAllowedTransitions('REFUNDED')).toHaveLength(0);
  });

  it('returns empty array for unknown status', () => {
    expect(getAllowedTransitions('UNKNOWN')).toHaveLength(0);
  });
});

describe('REFUNDABLE_STATUSES', () => {
  it('includes CONFIRMED, PROCESSING, SHIPPED, DELIVERED', () => {
    expect(REFUNDABLE_STATUSES.has('CONFIRMED')).toBe(true);
    expect(REFUNDABLE_STATUSES.has('PROCESSING')).toBe(true);
    expect(REFUNDABLE_STATUSES.has('SHIPPED')).toBe(true);
    expect(REFUNDABLE_STATUSES.has('DELIVERED')).toBe(true);
  });

  it('excludes AWAITING_PAYMENT', () => {
    expect(REFUNDABLE_STATUSES.has('AWAITING_PAYMENT')).toBe(false);
  });

  it('excludes CANCELLED', () => {
    expect(REFUNDABLE_STATUSES.has('CANCELLED')).toBe(false);
  });
});
