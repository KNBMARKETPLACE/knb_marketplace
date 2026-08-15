/**
 * KNB Marketplace — Payment Adapter Registry
 *
 * Selects the appropriate payment adapter based on available secrets.
 * Falls back to MockPaymentAdapter when PAYSTACK_SECRET_KEY is not set.
 */

import { getSecret } from '#airo/secrets';
import type { PaymentAdapter } from './adapter.js';
import { PaystackAdapter } from './paystack-adapter.js';
import { MockPaymentAdapter } from './mock-adapter.js';

let _paystackAdapter: PaymentAdapter | null = null;
let _mockAdapter: PaymentAdapter | null = null;

export function getPaymentAdapter(provider: string = 'paystack'): PaymentAdapter {
  if (provider === 'paystack') {
    const secretKey = getSecret('PAYSTACK_SECRET_KEY');
    if (secretKey && typeof secretKey === 'string') {
      if (!_paystackAdapter) _paystackAdapter = new PaystackAdapter(secretKey);
      return _paystackAdapter;
    }
  }
  if (!_mockAdapter) _mockAdapter = new MockPaymentAdapter();
  return _mockAdapter;
}

export function resolveProviderId(requested: string = 'paystack'): string {
  if (requested === 'paystack') {
    const key = getSecret('PAYSTACK_SECRET_KEY');
    return (key && typeof key === 'string') ? 'paystack' : 'mock';
  }
  return 'mock';
}

export type { PaymentAdapter } from './adapter.js';
export type { InitializePaymentParams, InitializePaymentResult, ParsedWebhookPayload } from './adapter.js';
