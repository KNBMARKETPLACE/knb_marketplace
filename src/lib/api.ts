/**
 * KNB Marketplace — API client helpers
 *
 * Thin fetch wrappers for all storefront-facing endpoints.
 * All monetary values are in GHS (Ghanaian Cedi).
 */

// ── Types ─────────────────────────────────────────────────────────────────────

export interface Category {
  id: string;
  slug: string;
  name: string;
  imageUrl: string | null;
  productCount: number;
}

export interface ProductPrice {
  amount: number;
  baseAmount: number;
  currency: string;
  isOnSale: boolean;
  formattedAmount: string;
  formattedBaseAmount: string;
}

export interface ProductStock {
  status: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
  label: string;
}

export interface ProductSummary {
  id: string;
  slug: string;
  title: string;
  brand: string | null;
  isFeatured: boolean;
  image: { url: string; alt: string } | null;
  price: ProductPrice;
  stock: ProductStock;
}

export interface ProductDetail extends ProductSummary {
  description: string | null;
  weight: string | null;
  dimensions: string | null;
  sku: string;
  images: Array<{ id: string; imageUrl: string; altText: string | null; isPrimary: boolean }>;
  categories: Array<{ id: string; slug: string; name: string }>;
  seoTitle: string | null;
  seoDescription: string | null;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ProductListResponse {
  products: ProductSummary[];
  pagination: Pagination;
}

export interface DeliveryZone {
  id: string;
  zoneName: string;
  baseFee: string;
  estimatedDeliveryTime: string | null;
}

export interface CheckoutLineItem {
  productId: string;
  title: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface CheckoutCalculation {
  subtotal: number;
  discount: number;
  shippingFee: number;
  total: number;
  currency: string;
  lineItems: CheckoutLineItem[];
}

export interface OrderCreatedResponse {
  orderId: string;
  orderNumber: string;
  totalAmount: string;
  currency: string;
}

export interface PaymentInitResponse {
  checkoutUrl: string;
  reference: string;
  provider: string;
}

export interface OrderStatusItem {
  productId: string;
  title: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
}

export interface OrderDetail {
  id: string;
  orderNumber: string;
  status: string;
  totalAmount: string;
  currencyCode: string;
  createdAt: string;
  shippingAddressSnapshot: Record<string, unknown>;
  items: OrderStatusItem[];
  payment: {
    provider: string | null;
    reference: string | null;
    status: string | null;
    paidAt: string | null;
  } | null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

async function apiFetch<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...options?.headers },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as Record<string, unknown>;
    const message = (body['error'] as string) ?? `HTTP ${res.status}`;
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

// ── Categories ────────────────────────────────────────────────────────────────

export async function fetchCategories(): Promise<Category[]> {
  const data = await apiFetch<{ categories: Category[] }>('/api/categories');
  return data.categories;
}

// ── Products ──────────────────────────────────────────────────────────────────

export interface ProductListParams {
  category?: string;
  search?: string;
  sort?: 'price_asc' | 'price_desc' | 'newest' | 'featured';
  page?: number;
  limit?: number;
}

export async function fetchProducts(params: ProductListParams = {}): Promise<ProductListResponse> {
  const qs = new URLSearchParams();
  if (params.category) qs.set('category', params.category);
  if (params.search)   qs.set('search', params.search);
  if (params.sort)     qs.set('sort', params.sort);
  if (params.page)     qs.set('page', String(params.page));
  if (params.limit)    qs.set('limit', String(params.limit));
  return apiFetch<ProductListResponse>(`/api/products?${qs}`);
}

export async function fetchProduct(slug: string): Promise<ProductDetail> {
  return apiFetch<ProductDetail>(`/api/products/${slug}`);
}

// ── Shipping zones ────────────────────────────────────────────────────────────

export async function fetchDeliveryZones(): Promise<DeliveryZone[]> {
  const data = await apiFetch<{ zones: DeliveryZone[] }>('/api/shipping/zones');
  return data.zones;
}

// ── Checkout ──────────────────────────────────────────────────────────────────

export interface CheckoutItem {
  productId: string;
  quantity: number;
}

export async function calculateCheckout(
  items: CheckoutItem[],
  deliveryZoneId: string,
  couponCode?: string
): Promise<CheckoutCalculation> {
  return apiFetch<CheckoutCalculation>('/api/checkout/calculate', {
    method: 'POST',
    body: JSON.stringify({ items, deliveryZoneId, couponCode }),
  });
}

export async function createOrder(payload: {
  items: CheckoutItem[];
  deliveryZoneId: string;
  couponCode?: string;
  deliveryAddress: Record<string, unknown>;
  guestEmail?: string;
}): Promise<OrderCreatedResponse> {
  return apiFetch<OrderCreatedResponse>('/api/checkout/order', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function initializePayment(
  orderId: string,
  provider: string = 'mock'
): Promise<PaymentInitResponse> {
  return apiFetch<PaymentInitResponse>('/api/payments/initialize', {
    method: 'POST',
    body: JSON.stringify({ orderId, provider }),
  });
}

// ── Orders ────────────────────────────────────────────────────────────────────

export async function fetchOrder(
  orderId: string,
  guestEmail?: string
): Promise<OrderDetail> {
  const qs = guestEmail ? `?guestEmail=${encodeURIComponent(guestEmail)}` : '';
  return apiFetch<OrderDetail>(`/api/orders/${orderId}${qs}`);
}

// ── Formatting ────────────────────────────────────────────────────────────────

export function formatGHS(amount: number | string | null | undefined): string {
  if (amount === null || amount === undefined) return 'GH₵\u00a00.00';
  const n = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (isNaN(n)) return 'GH₵\u00a00.00';
  return `GH₵\u00a0${n.toFixed(2)}`;
}
