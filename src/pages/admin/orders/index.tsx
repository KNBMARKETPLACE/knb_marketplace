/**
 * KNB Admin — Orders & Fulfillment List
 */

import { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Helmet } from '@dr.pogodin/react-helmet';
import { Search, ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react';
import {
  fetchAdminOrders,
  formatGHS,
  formatDateTime,
  type AdminOrder,
  type Pagination,
} from '@/lib/admin-api';

const STATUS_TABS = [
  { value: '',                  label: 'All' },
  { value: 'AWAITING_PAYMENT',  label: 'Awaiting Payment' },
  { value: 'CONFIRMED',         label: 'Confirmed' },
  { value: 'PROCESSING',        label: 'Processing' },
  { value: 'SHIPPED',           label: 'Shipped' },
  { value: 'DELIVERED',         label: 'Delivered' },
  { value: 'FULFILLMENT_REVIEW',label: 'Review' },
  { value: 'CANCELLED',         label: 'Cancelled' },
];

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

export default function AdminOrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const statusParam = searchParams.get('status') ?? '';
  const pageParam   = parseInt(searchParams.get('page') ?? '1', 10);

  const [orders, setOrders]       = useState<AdminOrder[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading]     = useState(true);
  const [search, setSearch]       = useState('');
  const [searchInput, setSearchInput] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminOrders({
        status: statusParam || undefined,
        search: search || undefined,
        page: pageParam,
        limit: 25,
      });
      setOrders(res.data);
      setPagination(res.pagination);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [statusParam, search, pageParam]);

  useEffect(() => { load(); }, [load]);

  const setStatus = (s: string) => {
    const next = new URLSearchParams(searchParams);
    if (s) next.set('status', s); else next.delete('status');
    next.delete('page');
    setSearchParams(next);
  };

  const setPage = (p: number) => {
    const next = new URLSearchParams(searchParams);
    next.set('page', String(p));
    setSearchParams(next);
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearch(searchInput.trim());
    const next = new URLSearchParams(searchParams);
    next.delete('page');
    setSearchParams(next);
  };

  return (
    <>
      <Helmet>
        <title>Orders — KNB Admin</title>
        <meta name="description" content="KNB Marketplace admin — manage and fulfil customer orders." />
        <link rel="canonical" href="https://knbqt.com/admin/orders" />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      <div className="px-5 py-6 max-w-7xl mx-auto space-y-5">
        <div>
          <h1 className="text-xl font-bold text-foreground">Orders & Fulfillment</h1>
          <p className="text-sm text-muted-foreground">
            {pagination ? `${pagination.total.toLocaleString()} total orders` : 'Loading…'}
          </p>
        </div>

        {/* Search */}
        <form onSubmit={handleSearch} className="flex gap-2 max-w-sm">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Order number or email…"
              className="w-full h-10 pl-9 pr-3 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          <button
            type="submit"
            className="h-10 px-4 rounded-xl bg-primary text-white text-sm font-medium hover:bg-primary/90 transition"
          >
            Search
          </button>
        </form>

        {/* Status tabs */}
        <div className="flex flex-wrap gap-1.5">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.value}
              onClick={() => setStatus(tab.value)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition border ${
                statusParam === tab.value
                  ? 'bg-primary text-white border-primary'
                  : 'bg-background text-muted-foreground border-border hover:border-primary/40 hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Table */}
        <div className="bg-card border border-border rounded-2xl overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-10 bg-muted rounded-xl animate-pulse" />
              ))}
            </div>
          ) : orders.length === 0 ? (
            <div className="py-16 text-center text-muted-foreground text-sm">No orders found.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30">
                    <th className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground">Order #</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Customer</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Status</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Total</th>
                    <th className="text-right px-5 py-3 text-xs font-semibold text-muted-foreground">Date</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {orders.map((order) => (
                    <tr key={order.id} className="hover:bg-muted/20 transition">
                      <td className="px-5 py-3">
                        <span className="font-mono text-xs font-semibold">{order.orderNumber}</span>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground truncate max-w-[180px]">
                        {order.guestEmail ?? order.userId ?? '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full ${STATUS_STYLES[order.status] ?? 'bg-muted text-muted-foreground'}`}>
                          {order.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-sm">
                        {formatGHS(parseFloat(order.totalAmount))}
                      </td>
                      <td className="px-5 py-3 text-right text-xs text-muted-foreground whitespace-nowrap">
                        {formatDateTime(order.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to={`/admin/orders/${order.id}`}
                          className="inline-flex items-center gap-1 text-xs text-primary hover:underline font-medium"
                        >
                          View <ArrowRight className="h-3 w-3" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Pagination */}
        {pagination && pagination.totalPages > 1 && (
          <div className="flex items-center justify-center gap-2">
            <button
              disabled={pageParam <= 1}
              onClick={() => setPage(pageParam - 1)}
              className="flex items-center justify-center h-9 w-9 rounded-lg border border-border hover:bg-muted disabled:opacity-40 transition"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-sm text-muted-foreground px-2">
              Page {pageParam} of {pagination.totalPages}
            </span>
            <button
              disabled={pageParam >= pagination.totalPages}
              onClick={() => setPage(pageParam + 1)}
              className="flex items-center justify-center h-9 w-9 rounded-lg border border-border hover:bg-muted disabled:opacity-40 transition"
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </>
  );
}
