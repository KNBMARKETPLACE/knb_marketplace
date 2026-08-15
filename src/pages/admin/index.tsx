/**
 * KNB Admin — Overview Dashboard
 * GET /api/admin/reports/overview + GET /api/admin/orders (recent 5)
 */

import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from '@dr.pogodin/react-helmet';
import {
  TrendingUp,
  ShoppingBag,
  Clock,
  AlertTriangle,
  Package,
  RefreshCw,
  Loader2,
  ArrowRight,
  CheckCircle,
} from 'lucide-react';
import {
  fetchOverview,
  fetchAdminOrders,
  triggerSumundiSync,
  formatGHS,
  formatDateTime,
  type OverviewMetrics,
  type AdminOrder,
} from '@/lib/admin-api';

const STATUS_STYLES: Record<string, string> = {
  AWAITING_PAYMENT:  'bg-yellow-100 text-yellow-700',
  CONFIRMED:         'bg-blue-100 text-blue-700',
  PROCESSING:        'bg-indigo-100 text-indigo-700',
  SHIPPED:           'bg-purple-100 text-purple-700',
  DELIVERED:         'bg-green-100 text-green-700',
  PAYMENT_FAILED:    'bg-red-100 text-red-600',
  CANCELLED:         'bg-gray-100 text-gray-600',
  REFUNDED:          'bg-gray-100 text-gray-600',
  FULFILLMENT_REVIEW:'bg-orange-100 text-orange-700',
};

function KpiCard({
  label,
  value,
  icon: Icon,
  color,
  sub,
}: {
  label: string;
  value: string | number;
  icon: React.ElementType;
  color: string;
  sub?: string;
}) {
  return (
    <div className="bg-card border border-border rounded-2xl p-5 flex items-start gap-4">
      <div className={`h-11 w-11 rounded-xl flex items-center justify-center flex-shrink-0 ${color}`}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground mb-0.5">{label}</p>
        <p className="text-2xl font-bold text-foreground leading-tight">{value}</p>
        {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

export default function AdminOverviewPage() {
  const [metrics, setMetrics]     = useState<OverviewMetrics | null>(null);
  const [orders, setOrders]       = useState<AdminOrder[]>([]);
  const [loading, setLoading]     = useState(true);
  const [syncing, setSyncing]     = useState(false);
  const [syncMsg, setSyncMsg]     = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const [m, o] = await Promise.all([
        fetchOverview(),
        fetchAdminOrders({ limit: 8, page: 1 }),
      ]);
      setMetrics(m);
      setOrders(o.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleSync = async () => {
    setSyncing(true);
    setSyncMsg('');
    try {
      const res = await triggerSumundiSync();
      setSyncMsg(`Sync complete — ${res.synced ?? 0} products updated.`);
      load();
    } catch (err) {
      setSyncMsg(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <>
      <Helmet>
        <title>Overview — KNB Admin</title>
        <meta name="description" content="KNB Marketplace admin dashboard — revenue, orders, and inventory overview." />
        <link rel="canonical" href="https://knbqt.com/admin" />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      <div className="px-5 py-6 max-w-7xl mx-auto space-y-7">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-xl font-bold text-foreground">Dashboard Overview</h1>
            <p className="text-sm text-muted-foreground">KNB Marketplace — live store metrics</p>
          </div>
          <div className="flex items-center gap-3">
            {syncMsg && (
              <span className="flex items-center gap-1.5 text-xs text-green-700 bg-green-100 px-3 py-1.5 rounded-full">
                <CheckCircle className="h-3.5 w-3.5" />
                {syncMsg}
              </span>
            )}
            <button
              onClick={handleSync}
              disabled={syncing}
              className="flex items-center gap-2 px-4 py-2 rounded-xl border border-border text-sm font-medium hover:bg-muted disabled:opacity-50 transition"
            >
              {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Sync Sumundi
            </button>
          </div>
        </div>

        {/* KPI cards */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-24 rounded-2xl bg-muted animate-pulse" />
            ))}
          </div>
        ) : metrics ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              label="Total Revenue"
              value={formatGHS(metrics.totalRevenue)}
              icon={TrendingUp}
              color="bg-green-100 text-green-700"
              sub="Confirmed + delivered orders"
            />
            <KpiCard
              label="Total Orders"
              value={metrics.totalOrders.toLocaleString()}
              icon={ShoppingBag}
              color="bg-blue-100 text-blue-700"
              sub="All statuses"
            />
            <KpiCard
              label="Pending Fulfillment"
              value={metrics.pendingOrders}
              icon={Clock}
              color="bg-amber-100 text-amber-700"
              sub="Awaiting payment / confirmed / processing"
            />
            <KpiCard
              label="Low Stock Items"
              value={metrics.lowStockItems}
              icon={Package}
              color={metrics.lowStockItems > 0 ? 'bg-red-100 text-red-600' : 'bg-muted text-muted-foreground'}
              sub="1–5 units remaining"
            />
          </div>
        ) : null}

        {/* Fulfillment review alert */}
        {metrics && metrics.fulfillmentReviewOrders > 0 && (
          <div className="flex items-center gap-3 p-4 rounded-2xl bg-orange-50 border border-orange-200 text-orange-800 text-sm">
            <AlertTriangle className="h-5 w-5 flex-shrink-0" />
            <span>
              <strong>{metrics.fulfillmentReviewOrders}</strong> order{metrics.fulfillmentReviewOrders !== 1 ? 's' : ''} require manual fulfillment review (payment amount mismatch).{' '}
              <Link to="/admin/orders?status=FULFILLMENT_REVIEW" className="font-semibold underline hover:no-underline">
                Review now
              </Link>
            </span>
          </div>
        )}

        {/* Recent orders */}
        <div className="bg-card border border-border rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-border">
            <h2 className="text-sm font-semibold text-foreground">Recent Orders</h2>
            <Link
              to="/admin/orders"
              className="flex items-center gap-1 text-xs text-primary hover:underline font-medium"
            >
              View all <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          {loading ? (
            <div className="p-5 space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-10 bg-muted rounded-xl animate-pulse" />
              ))}
            </div>
          ) : orders.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground text-sm">No orders yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30">
                    <th className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground">Order</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Customer</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Status</th>
                    <th className="text-right px-5 py-3 text-xs font-semibold text-muted-foreground">Total</th>
                    <th className="text-right px-5 py-3 text-xs font-semibold text-muted-foreground">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {orders.map((order) => (
                    <tr key={order.id} className="hover:bg-muted/20 transition">
                      <td className="px-5 py-3">
                        <Link
                          to={`/admin/orders/${order.id}`}
                          className="font-mono text-xs font-semibold text-primary hover:underline"
                        >
                          {order.orderNumber}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground text-xs truncate max-w-[160px]">
                        {order.guestEmail ?? order.userId ?? '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full ${STATUS_STYLES[order.status] ?? 'bg-muted text-muted-foreground'}`}>
                          {order.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right font-semibold">
                        {formatGHS(parseFloat(order.totalAmount))}
                      </td>
                      <td className="px-5 py-3 text-right text-xs text-muted-foreground whitespace-nowrap">
                        {formatDateTime(order.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
