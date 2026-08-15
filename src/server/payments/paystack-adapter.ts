/**
 * KNB Marketplace — Paystack Payment Adapter
 *
 * Implements PaymentAdapter for Paystack (Ghana/Nigeria).
 * Webhook signature: HMAC-SHA512 using secret key.
 * Amount convention: GHS × 100 = pesewas.
 * Docs: https://paystack.com/docs/api/transaction/
 */

import { createHmac, timingSafeEqual } from 'crypto';
import type {
  PaymentAdapter,
  InitializePaymentParams,
  InitializePaymentResult,
  ParsedWebhookPayload,
} from './adapter.js';

export class PaystackAdapter implements PaymentAdapter {
  readonly providerId = 'paystack';
  private readonly secretKey: string;
  private readonly baseUrl = 'https://api.paystack.co';

  constructor(secretKey: string) {
    if (!secretKey) throw new Error('PaystackAdapter: secretKey is required');
    this.secretKey = secretKey;
  }

  async initializePayment(params: InitializePaymentParams): Promise<InitializePaymentResult> {
    const amountInPesewas = Math.round(params.amount * 100);
    const reference = this.generateReference(params.orderId);

    const body = {
      email: params.email,
      amount: amountInPesewas,
      currency: params.currency,
      reference,
      callback_url: params.callbackUrl,
      metadata: {
        order_id: params.orderId,
        order_number: params.orderNumber,
        phone: params.phone,
        custom_fields: [
          { display_name: 'Order Number', variable_name: 'order_number', value: params.orderNumber },
        ],
      },
    };

    const response = await fetch(`${this.baseUrl}/transaction/initialize`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => 'unknown error');
      throw new Error(`Paystack initialization failed (${response.status}): ${errorText}`);
    }

    const json = (await response.json()) as {
      status: boolean;
      data?: { authorization_url: string; reference: string };
      message?: string;
    };

    if (!json.status || !json.data) {
      throw new Error(`Paystack initialization error: ${json.message ?? 'no data returned'}`);
    }

    return { paymentUrl: json.data.authorization_url, reference: json.data.reference };
  }

  verifyWebhookSignature(rawBody: Buffer | string, signatureHeader: string, secret: string): boolean {
    if (!signatureHeader) return false;
    const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody;
    const expected = createHmac('sha512', secret).update(bodyStr).digest('hex');
    try {
      const expectedBuf = Buffer.from(expected, 'hex');
      const receivedBuf = Buffer.from(signatureHeader, 'hex');
      if (expectedBuf.length !== receivedBuf.length) return false;
      return timingSafeEqual(expectedBuf, receivedBuf);
    } catch {
      return false;
    }
  }

  parseWebhookPayload(body: Record<string, unknown>): ParsedWebhookPayload {
    const event = String(body['event'] ?? '');
    const data = (body['data'] ?? {}) as Record<string, unknown>;
    const reference = String(data['reference'] ?? '');
    const rawStatus = String(data['status'] ?? 'failed');
    const amountPesewas = Number(data['amount'] ?? 0);
    const amount = amountPesewas / 100;
    const currency = String(data['currency'] ?? 'GHS');
    const paystackId = String(data['id'] ?? '');
    const eventId = `paystack:${event}:${paystackId}`;

    const status: ParsedWebhookPayload['status'] =
      rawStatus === 'success' ? 'SUCCESS' :
      rawStatus === 'pending' ? 'PENDING' : 'FAILED';

    return { eventId, reference, status, amount, currency, rawStatus };
  }

  private generateReference(orderId: string): string {
    const shortId = orderId.replace(/-/g, '').slice(0, 8).toUpperCase();
    const ts = Date.now().toString(36).toUpperCase();
    return `KNB-${shortId}-${ts}`;
  }
}
