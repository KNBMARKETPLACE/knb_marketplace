/**
 * KNB Marketplace — Mock / Sandbox Payment Adapter
 *
 * Used when PAYSTACK_SECRET_KEY is not configured (development / CI).
 * verifyWebhookSignature accepts the sentinel "mock-valid" signature.
 * ⚠️  NEVER use in production.
 */

import { createHash } from 'crypto';
import type { PaymentAdapter, InitializePaymentParams, InitializePaymentResult, ParsedWebhookPayload } from './adapter.js';

export class MockPaymentAdapter implements PaymentAdapter {
  readonly providerId = 'mock';

  async initializePayment(params: InitializePaymentParams): Promise<InitializePaymentResult> {
    const reference = createHash('sha256')
      .update(`${params.orderId}:${params.amount}:${Date.now()}`)
      .digest('hex')
      .slice(0, 16)
      .toUpperCase();

    const paymentUrl = `/sandbox/checkout?ref=${reference}&order=${params.orderNumber}&amount=${params.amount}`;
    return { paymentUrl, reference };
  }

  verifyWebhookSignature(
    _rawBody: Buffer | string,
    signatureHeader: string,
    _secret: string
  ): boolean {
    return signatureHeader === 'mock-valid';
  }

  parseWebhookPayload(body: Record<string, unknown>): ParsedWebhookPayload {
    const data = (body['data'] ?? {}) as Record<string, unknown>;
    const event = String(body['event'] ?? 'charge.success');
    const reference = String(data['reference'] ?? '');
    const rawStatus = String(data['status'] ?? 'success');
    const amount = Number(data['amount'] ?? 0);
    const currency = String(data['currency'] ?? 'GHS');

    const eventId = createHash('sha256')
      .update(`${event}:${reference}`)
      .digest('hex')
      .slice(0, 32);

    const status: ParsedWebhookPayload['status'] =
      rawStatus === 'success' ? 'SUCCESS' :
      rawStatus === 'pending' ? 'PENDING' : 'FAILED';

    return { eventId, reference, status, amount, currency, rawStatus };
  }
}
