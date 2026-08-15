/**
 * Payment Adapter Tests
 *
 * Covers:
 *   1. MockPaymentAdapter — initializePayment, verifyWebhookSignature, parseWebhookPayload
 *   2. PaystackAdapter — verifyWebhookSignature (HMAC-SHA512), parseWebhookPayload
 *   3. Adapter registry — resolveProviderId falls back to mock when key absent
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHmac } from 'crypto';
import { MockPaymentAdapter } from '../mock-adapter.js';
import { PaystackAdapter } from '../paystack-adapter.js';

// ── Mock getSecret so PaystackAdapter can be instantiated without real keys ───
vi.mock('#airo/secrets', () => ({
  getSecret: vi.fn().mockReturnValue(null),
}));

// ── MockPaymentAdapter ────────────────────────────────────────────────────────

describe('MockPaymentAdapter', () => {
  const adapter = new MockPaymentAdapter();

  it('has providerId "mock"', () => {
    expect(adapter.providerId).toBe('mock');
  });

  describe('initializePayment', () => {
    it('returns a paymentUrl and reference', async () => {
      const result = await adapter.initializePayment({
        orderId: '550e8400-e29b-41d4-a716-446655440001',
        orderNumber: 'KNB-20260815-001234',
        amount: 125.50,
        currency: 'GHS',
        email: 'customer@example.com',
        phone: '+233201234567',
        callbackUrl: 'https://knbqt.com/api/payments/webhook/mock',
      });

      expect(result.paymentUrl).toContain('/sandbox/checkout');
      expect(result.paymentUrl).toContain('KNB-20260815-001234');
      expect(result.reference).toHaveLength(16);
      expect(result.reference).toMatch(/^[A-F0-9]{16}$/);
    });

    it('generates a different reference on each call (timestamp component)', async () => {
      const params = {
        orderId: '550e8400-e29b-41d4-a716-446655440001',
        orderNumber: 'KNB-20260815-001234',
        amount: 50.00,
        currency: 'GHS',
        email: 'a@b.com',
        phone: '+233201234567',
        callbackUrl: 'https://knbqt.com/api/payments/webhook/mock',
      };
      const r1 = await adapter.initializePayment(params);
      await new Promise((r) => setTimeout(r, 2)); // ensure different timestamp
      const r2 = await adapter.initializePayment(params);
      // References are derived from timestamp — they should differ
      expect(r1.reference).not.toBe(r2.reference);
    });
  });

  describe('verifyWebhookSignature', () => {
    it('accepts the sentinel "mock-valid" signature', () => {
      expect(adapter.verifyWebhookSignature('body', 'mock-valid', 'any-secret')).toBe(true);
    });

    it('rejects any other signature value', () => {
      expect(adapter.verifyWebhookSignature('body', 'wrong', 'any-secret')).toBe(false);
      expect(adapter.verifyWebhookSignature('body', '', 'any-secret')).toBe(false);
      expect(adapter.verifyWebhookSignature('body', 'MOCK-VALID', 'any-secret')).toBe(false);
    });
  });

  describe('parseWebhookPayload', () => {
    it('parses a success event', () => {
      const body = {
        event: 'charge.success',
        data: {
          reference: 'REF-ABC123',
          status: 'success',
          amount: 12550,
          currency: 'GHS',
        },
      };
      const result = adapter.parseWebhookPayload(body);
      expect(result.status).toBe('SUCCESS');
      expect(result.reference).toBe('REF-ABC123');
      expect(result.amount).toBe(12550);
      expect(result.currency).toBe('GHS');
      expect(result.rawStatus).toBe('success');
      expect(result.eventId).toHaveLength(32);
    });

    it('parses a failed event', () => {
      const body = {
        event: 'charge.failed',
        data: { reference: 'REF-FAIL', status: 'failed', amount: 0, currency: 'GHS' },
      };
      const result = adapter.parseWebhookPayload(body);
      expect(result.status).toBe('FAILED');
    });

    it('parses a pending event', () => {
      const body = {
        event: 'charge.pending',
        data: { reference: 'REF-PEND', status: 'pending', amount: 5000, currency: 'GHS' },
      };
      const result = adapter.parseWebhookPayload(body);
      expect(result.status).toBe('PENDING');
    });

    it('produces a stable eventId for the same event+reference', () => {
      const body = {
        event: 'charge.success',
        data: { reference: 'STABLE-REF', status: 'success', amount: 100, currency: 'GHS' },
      };
      const r1 = adapter.parseWebhookPayload(body);
      const r2 = adapter.parseWebhookPayload(body);
      expect(r1.eventId).toBe(r2.eventId);
    });

    it('produces different eventIds for different events on same reference', () => {
      const base = { data: { reference: 'SAME-REF', status: 'success', amount: 100, currency: 'GHS' } };
      const r1 = adapter.parseWebhookPayload({ ...base, event: 'charge.success' });
      const r2 = adapter.parseWebhookPayload({ ...base, event: 'charge.failed' });
      expect(r1.eventId).not.toBe(r2.eventId);
    });
  });
});

// ── PaystackAdapter ───────────────────────────────────────────────────────────

describe('PaystackAdapter', () => {
  const SECRET = 'sk_test_supersecretkey1234567890abcdef';
  const adapter = new PaystackAdapter(SECRET);

  it('has providerId "paystack"', () => {
    expect(adapter.providerId).toBe('paystack');
  });

  it('throws when constructed without a secret key', () => {
    expect(() => new PaystackAdapter('')).toThrow('secretKey is required');
  });

  describe('verifyWebhookSignature', () => {
    const body = JSON.stringify({ event: 'charge.success', data: { reference: 'REF-001' } });

    function sign(payload: string, secret: string): string {
      return createHmac('sha512', secret).update(payload).digest('hex');
    }

    it('accepts a valid HMAC-SHA512 signature', () => {
      const sig = sign(body, SECRET);
      expect(adapter.verifyWebhookSignature(body, sig, SECRET)).toBe(true);
    });

    it('accepts a Buffer body', () => {
      const buf = Buffer.from(body, 'utf8');
      const sig = sign(body, SECRET);
      expect(adapter.verifyWebhookSignature(buf, sig, SECRET)).toBe(true);
    });

    it('rejects a tampered body', () => {
      const sig = sign(body, SECRET);
      const tampered = body.replace('REF-001', 'REF-EVIL');
      expect(adapter.verifyWebhookSignature(tampered, sig, SECRET)).toBe(false);
    });

    it('rejects a wrong secret', () => {
      const sig = sign(body, 'wrong-secret');
      expect(adapter.verifyWebhookSignature(body, sig, SECRET)).toBe(false);
    });

    it('rejects an empty signature header', () => {
      expect(adapter.verifyWebhookSignature(body, '', SECRET)).toBe(false);
    });

    it('rejects a non-hex signature gracefully', () => {
      expect(adapter.verifyWebhookSignature(body, 'not-hex!!', SECRET)).toBe(false);
    });
  });

  describe('parseWebhookPayload', () => {
    it('converts pesewas to GHS (÷ 100)', () => {
      const body = {
        event: 'charge.success',
        data: {
          id: 12345,
          reference: 'PS-REF-001',
          status: 'success',
          amount: 12550,   // 125.50 GHS in pesewas
          currency: 'GHS',
        },
      };
      const result = adapter.parseWebhookPayload(body);
      expect(result.amount).toBeCloseTo(125.50, 2);
      expect(result.currency).toBe('GHS');
      expect(result.status).toBe('SUCCESS');
      expect(result.reference).toBe('PS-REF-001');
    });

    it('builds eventId from event type and data.id', () => {
      const body = {
        event: 'charge.success',
        data: { id: 99, reference: 'R', status: 'success', amount: 1000, currency: 'GHS' },
      };
      const result = adapter.parseWebhookPayload(body);
      expect(result.eventId).toBe('paystack:charge.success:99');
    });

    it('maps "failed" status to FAILED', () => {
      const body = {
        event: 'charge.failed',
        data: { id: 1, reference: 'R', status: 'failed', amount: 0, currency: 'GHS' },
      };
      expect(adapter.parseWebhookPayload(body).status).toBe('FAILED');
    });

    it('maps "pending" status to PENDING', () => {
      const body = {
        event: 'charge.pending',
        data: { id: 2, reference: 'R', status: 'pending', amount: 5000, currency: 'GHS' },
      };
      expect(adapter.parseWebhookPayload(body).status).toBe('PENDING');
    });

    it('handles missing fields gracefully without throwing', () => {
      expect(() => adapter.parseWebhookPayload({})).not.toThrow();
    });
  });
});

// ── Adapter registry ──────────────────────────────────────────────────────────

describe('resolveProviderId', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('returns "mock" when PAYSTACK_SECRET_KEY is not set', async () => {
    vi.doMock('#airo/secrets', () => ({ getSecret: () => null }));
    const { resolveProviderId } = await import('../index.js');
    expect(resolveProviderId('paystack')).toBe('mock');
  });

  it('returns "paystack" when PAYSTACK_SECRET_KEY is set', async () => {
    vi.doMock('#airo/secrets', () => ({ getSecret: () => 'sk_live_abc123' }));
    const { resolveProviderId } = await import('../index.js');
    expect(resolveProviderId('paystack')).toBe('paystack');
  });

  it('always returns "mock" for unknown providers', async () => {
    vi.doMock('#airo/secrets', () => ({ getSecret: () => null }));
    const { resolveProviderId } = await import('../index.js');
    expect(resolveProviderId('hubtel')).toBe('mock');
    expect(resolveProviderId('mtn_momo')).toBe('mock');
  });
});
