/**
 * KNB Marketplace — Payment Adapter Interface
 *
 * Defines the contract every payment provider adapter must implement.
 * The application layer only depends on this interface — swapping
 * providers (Paystack → Hubtel → MTN MoMo) requires no changes outside
 * the adapter directory.
 *
 * Security invariants:
 *   - Raw card / MoMo credentials NEVER touch our server.
 *   - initializePayment returns a hosted checkout URL; the customer
 *     enters credentials on the provider's page.
 *   - verifyWebhookSignature MUST be called before any payload is trusted.
 *   - parseWebhookPayload MUST only be called after verifyWebhookSignature.
 */

export interface InitializePaymentParams {
  orderId: string;
  orderNumber: string;
  amount: number;
  currency: string;
  email: string;
  phone: string;
  callbackUrl: string;
}

export interface InitializePaymentResult {
  paymentUrl: string;
  reference: string;
}

export interface ParsedWebhookPayload {
  eventId: string;
  reference: string;
  status: 'SUCCESS' | 'FAILED' | 'PENDING';
  amount: number;
  currency: string;
  rawStatus: string;
}

export interface PaymentAdapter {
  readonly providerId: string;
  initializePayment(params: InitializePaymentParams): Promise<InitializePaymentResult>;
  verifyWebhookSignature(rawBody: Buffer | string, signatureHeader: string, secret: string): boolean;
  parseWebhookPayload(body: Record<string, unknown>): ParsedWebhookPayload;
}
