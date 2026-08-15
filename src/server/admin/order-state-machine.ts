/**
 * Order status state machine.
 *
 * Defines the valid transitions an admin can trigger manually.
 * Webhook-driven transitions (AWAITING_PAYMENT → CONFIRMED / PAYMENT_FAILED)
 * are handled by the payment webhook handler and are NOT in this map.
 *
 * Terminal states: DELIVERED, REFUNDED — no further transitions allowed.
 */

export type OrderStatus =
  | 'AWAITING_PAYMENT'
  | 'CONFIRMED'
  | 'PROCESSING'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'PAYMENT_FAILED'
  | 'FULFILLMENT_REVIEW'
  | 'CANCELLED'
  | 'REFUNDED'
  | 'PARTIALLY_REFUNDED';

/**
 * Admin-allowed transitions.
 * Key = current status; value = set of statuses the admin may move to.
 */
const ADMIN_TRANSITIONS: Record<string, Set<string>> = {
  CONFIRMED: new Set(['PROCESSING', 'CANCELLED']),
  PROCESSING: new Set(['SHIPPED', 'CANCELLED']),
  SHIPPED: new Set(['DELIVERED', 'CANCELLED']),
  FULFILLMENT_REVIEW: new Set(['PROCESSING', 'CANCELLED']),
  // Allow re-attempting after payment failure (e.g. manual payment confirmed offline)
  PAYMENT_FAILED: new Set(['CANCELLED']),
  // Delivered orders can only be refunded (via the refund endpoint, not status update)
  DELIVERED: new Set([]),
  // Terminal states
  CANCELLED: new Set([]),
  REFUNDED: new Set([]),
  PARTIALLY_REFUNDED: new Set([]),
  // Should not be manually moved by admin
  AWAITING_PAYMENT: new Set(['CANCELLED']),
};

export function canTransition(from: string, to: string): boolean {
  return ADMIN_TRANSITIONS[from]?.has(to) ?? false;
}

export function getAllowedTransitions(from: string): string[] {
  return Array.from(ADMIN_TRANSITIONS[from] ?? []);
}

/** Statuses that allow a refund to be initiated. */
export const REFUNDABLE_STATUSES = new Set(['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED']);
