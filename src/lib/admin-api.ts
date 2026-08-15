/**
 * KNB Marketplace — Admin API client
 * Typed fetch helpers for all /api/admin/* endpoints.
 */

// ── Types ─────────────────────────────────────────────────────────────────────

export interface AdminUser {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  role: string;
  mfaEnabled: boolean;
  createdAt: string;
}

export interface OverviewMetrics {
  totalRevenue: number;
  totalOrders: number;
  pendingOrders: number;
  fulfillmentReviewOrders: number;
  lowStockItems: number;
}

export interface AdminOrder {
  id: string;
  orderNumber: string;
  status: string;
  totalAmount: string;
  currencyCode: string;
  userId: string | null;
  guestEmail: string | null;
  syncStatus: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminOrderDetail extends AdminOrder {
  shippingAddressSnapshot: Record<string, string>;
  idempotencyKey: string;
  items: Array<{
    id: string;
    productId: string;
    title: string;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
  }>;
  payment: {
    provider: string | null;
    reference: string | null;
    status: string | null;
    paidAt: string | null;
    amount: string | null;
  } | null;
}

export interface SalesDataPoint {
  date: string;
  revenue: number;
  orderCount: number;
}

export interface SalesReport {
  data: SalesDataPoint[];
  totals: { revenue: number; orders: number };
}

export interface InventoryItem {
  productId: string;
  sku: string;
  title: string;
  cachedQuantity: number;
  lastSyncedAt: string | null;
}

export interface Coupon {
  id: string;
  code: string;
  type: 'PERCENT' | 'FIXED';
  value: string;
  minOrderAmount: string | null;
  maxUses: number | null;
  usedCount: number;
  validFrom: string;
  validUntil: string;
  isActive: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string | null;
  action: string;
  resource: string | null;
  resourceId: string | null;
  ipAddress: string | null;
  diff: Record<string, unknown> | null;
  createdAt: string;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

async function adminFetch<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...options?.headers },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as Record<string, unknown>;
    const message = (body['error'] as string) ?? `HTTP ${res.status}`;
    const err = new Error(message) as Error & { status: number };
    err.status = res.status;
    throw err;
  }
  return res.json() as Promise<T>;
}

// ── Auth ──────────────────────────────────────────────────────────────────────

export async function fetchMe(): Promise<AdminUser> {
  return adminFetch<AdminUser>('/api/auth/me');
}

// ── Overview ──────────────────────────────────────────────────────────────────

export async function fetchOverview(): Promise<OverviewMetrics> {
  return adminFetch<OverviewMetrics>('/api/admin/reports/overview');
}

export async function fetchSalesReport(params: { dateFrom?: string; dateTo?: string; groupBy?: string } = {}): Promise<SalesReport> {
  const qs = new URLSearchParams();
  if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
  if (params.dateTo)   qs.set('dateTo', params.dateTo);
  if (params.groupBy)  qs.set('groupBy', params.groupBy);
  return adminFetch<SalesReport>(`/api/admin/reports/sales?${qs}`);
}

// ── Orders ────────────────────────────────────────────────────────────────────

export interface OrderListParams {
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
}

export async function fetchAdminOrders(params: OrderListParams = {}): Promise<{ data: AdminOrder[]; pagination: Pagination }> {
  const qs = new URLSearchParams();
  if (params.page)     qs.set('page', String(params.page));
  if (params.limit)    qs.set('limit', String(params.limit));
  if (params.status)   qs.set('status', params.status);
  if (params.search)   qs.set('search', params.search);
  if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
  if (params.dateTo)   qs.set('dateTo', params.dateTo);
  return adminFetch(`/api/admin/orders?${qs}`);
}

export async function fetchAdminOrder(id: string): Promise<AdminOrderDetail> {
  return adminFetch<AdminOrderDetail>(`/api/admin/orders/${id}`);
}

export async function updateOrderStatus(id: string, status: string): Promise<{ ok: boolean }> {
  return adminFetch(`/api/admin/orders/${id}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status }),
  });
}

export async function issueRefund(id: string, payload: { amount?: number; reason: string }): Promise<{ ok: boolean }> {
  return adminFetch(`/api/admin/orders/${id}/refund`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ── Inventory ─────────────────────────────────────────────────────────────────

export interface SyncStatus {
  lastSyncedAt: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
  totalSyncedSkus: number;
}

export interface SyncBatchResult {
  synced: number;
  created: number;
  errors: { sku: string; error: string }[];
  total: number;
}

export async function fetchSyncStatus(): Promise<SyncStatus> {
  return adminFetch<SyncStatus>('/api/integrations/sumundi/sync-status');
}

export async function fetchInventory(params: { page?: number; limit?: number } = {}): Promise<{ data: InventoryItem[]; pagination: Pagination }> {
  const qs = new URLSearchParams();
  if (params.page)  qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  // Inventory data comes from the products endpoint with stock info
  return adminFetch(`/api/products?${qs}`).then((res: unknown) => {
    const r = res as { products: Array<{ id: string; sku: string; title: string; stock: { status: string }; cachedQuantity?: number; lastSyncedAt?: string }>; pagination: Pagination };
    return {
      data: r.products.map((p) => ({
        productId: p.id,
        sku: p.sku ?? '',
        title: p.title,
        cachedQuantity: p.cachedQuantity ?? 0,
        lastSyncedAt: p.lastSyncedAt ?? null,
      })),
      pagination: r.pagination,
    };
  });
}

export async function triggerSumundiSync(payload?: { items: unknown[] }): Promise<SyncBatchResult> {
  return adminFetch<SyncBatchResult>('/api/integrations/sumundi/sync-batch/admin-trigger', {
    method: 'POST',
    body: JSON.stringify(payload ?? { items: [] }),
  });
}

// ── Coupons ───────────────────────────────────────────────────────────────────

export async function fetchCoupons(params: { page?: number; limit?: number } = {}): Promise<{ data: Coupon[]; pagination: Pagination }> {
  const qs = new URLSearchParams();
  if (params.page)  qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  return adminFetch(`/api/admin/coupons?${qs}`);
}

export interface CreateCouponPayload {
  code: string;
  type: 'PERCENT' | 'FIXED';
  value: number;
  minOrderAmount?: number;
  maxUses?: number | null;
  validFrom: string;
  validUntil: string;
}

export async function createCoupon(payload: CreateCouponPayload): Promise<{ ok: boolean; coupon: Coupon }> {
  return adminFetch('/api/admin/coupons', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ── Users ─────────────────────────────────────────────────────────────────────

export async function fetchAdminUsers(params: { page?: number; limit?: number } = {}): Promise<{ data: AdminUser[]; pagination: Pagination }> {
  const qs = new URLSearchParams();
  if (params.page)  qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  return adminFetch(`/api/admin/users?${qs}`);
}

export async function updateUserRole(userId: string, role: string): Promise<{ ok: boolean }> {
  return adminFetch(`/api/admin/users/${userId}/role`, {
    method: 'PUT',
    body: JSON.stringify({ role }),
  });
}

// ── Audit log ─────────────────────────────────────────────────────────────────

export interface AuditLogParams {
  page?: number;
  limit?: number;
  action?: string;
  resource?: string;
  dateFrom?: string;
  dateTo?: string;
}

export async function fetchAuditLog(params: AuditLogParams = {}): Promise<{ data: AuditLogEntry[]; pagination: Pagination }> {
  const qs = new URLSearchParams();
  if (params.page)     qs.set('page', String(params.page));
  if (params.limit)    qs.set('limit', String(params.limit));
  if (params.action)   qs.set('action', params.action);
  if (params.resource) qs.set('resource', params.resource);
  if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
  if (params.dateTo)   qs.set('dateTo', params.dateTo);
  return adminFetch(`/api/admin/audit-logs?${qs}`);
}

// ── Formatting ────────────────────────────────────────────────────────────────

export function formatGHS(amount: number | string): string {
  const n = typeof amount === 'string' ? parseFloat(amount) : amount;
  return `GH₵\u00a0${n.toFixed(2)}`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GH', {
    year: 'numeric', month: 'short', day: 'numeric',
  });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GH', {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}
