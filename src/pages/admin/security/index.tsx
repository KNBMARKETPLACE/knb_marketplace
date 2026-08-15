/**
 * KNB Admin — Security Audit Log Viewer (OWNER only)
 * Route: /admin/audit-logs → rendered by this component
 */

import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Helmet } from '@dr.pogodin/react-helmet';
import { Shield, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import {
  fetchAuditLog,
  formatDateTime,
  type AuditLogEntry,
  type Pagination,
} from '@/lib/admin-api';

const ACTION_COLORS: Record<string, string> = {
  LOGIN:               'bg-green-100 text-green-700',
  LOGOUT:              'bg-gray-100 text-gray-600',
  REGISTER:            'bg-blue-100 text-blue-700',
  ORDER_STATUS_UPDATE: 'bg-indigo-100 text-indigo-700',
  REFUND_ISSUED:       'bg-red-100 text-red-600',
  COUPON_CREATE:       'bg-purple-100 text-purple-700',
  ROLE_UPDATE:         'bg-orange-100 text-orange-700',
  PRODUCT_UPDATE:      'bg-teal-100 text-teal-700',
  PROMOTION_CREATE:    'bg-pink-100 text-pink-700',
};

export default function AdminAuditPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const pageParam     = parseInt(searchParams.get('page') ?? '1', 10);
  const actionParam   = searchParams.get('action') ?? '';
  const resourceParam = searchParams.get('resource') ?? '';

  const [entries, setEntries]       = useState<AuditLogEntry[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading]       = useState(true);
  const [actionInput, setActionInput]     = useState(actionParam);
  const [resourceInput, setResourceInput] = useState(resourceParam);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAuditLog({
        page: pageParam,
        limit: 50,
        action: actionParam || undefined,
        resource: resourceParam || undefined,
      });
      setEntries(res.data);
      setPagination(res.pagination);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [pageParam, actionParam, resourceParam]);

  useEffect(() => { load(); }, [load]);

  const applyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    const next = new URLSearchParams();
    if (actionInput.trim())   next.set('action', actionInput.trim().toUpperCase());
    if (resourceInput.trim()) next.set('resource', resourceInput.trim().toLowerCase());
    setSearchParams(next);
  };

  const setPage = (p: number) => {
    const next = new URLSearchParams(searchParams);
    next.set('page', String(p));
    setSearchParams(next);
  };

  return (
    <>
      <Helmet>
        <title>Security Audit — KNB Admin</title>
        <meta name="description" content="KNB Marketplace admin — security audit event stream." />
        <link rel="canonical" href="https://knbqt.com/admin/security" />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      <div className="px-5 py-6 max-w-7xl mx-auto space-y-5">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-secondary/10 flex items-center justify-center">
            <Shield className="h-5 w-5 text-secondary" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-foreground">Security Audit</h1>
            <p className="text-sm text-muted-foreground">
              {pagination ? `${pagination.total.toLocaleString()} events recorded` : 'Loading…'}
            </p>
          </div>
        </div>

        {/* Filters */}
        <form onSubmit={applyFilters} className="flex flex-wrap gap-2 items-end">
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">Action</label>
            <input
              type="text"
              value={actionInput}
              onChange={(e) => setActionInput(e.target.value)}
              placeholder="e.g. LOGIN, REFUND_ISSUED"
              className="h-9 px-3 rounded-xl border border-border bg-background text-xs focus:outline-none focus:ring-2 focus:ring-primary/30 w-48"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">Resource</label>
            <input
              type="text"
              value={resourceInput}
              onChange={(e) => setResourceInput(e.target.value)}
              placeholder="e.g. orders, users"
              className="h-9 px-3 rounded-xl border border-border bg-background text-xs focus:outline-none focus:ring-2 focus:ring-primary/30 w-36"
            />
          </div>
          <button
            type="submit"
            className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-primary text-white text-xs font-semibold hover:bg-primary/90 transition"
          >
            <Search className="h-3.5 w-3.5" />
            Filter
          </button>
          {(actionParam || resourceParam) && (
            <button
              type="button"
              onClick={() => {
                setActionInput('');
                setResourceInput('');
                setSearchParams(new URLSearchParams());
              }}
              className="h-9 px-4 rounded-xl border border-border text-xs font-medium hover:bg-muted transition"
            >
              Clear
            </button>
          )}
        </form>

        {/* Event table */}
        <div className="bg-card border border-border rounded-2xl overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="h-10 bg-muted rounded-xl animate-pulse" />
              ))}
            </div>
          ) : entries.length === 0 ? (
            <div className="py-16 text-center text-muted-foreground text-sm">No audit events found.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30">
                    <th className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground whitespace-nowrap">Timestamp</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Action</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Resource</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Actor</th>
                    <th className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground">IP Address</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {entries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-muted/20 transition">
                      <td className="px-5 py-3 text-xs text-muted-foreground whitespace-nowrap">
                        {formatDateTime(entry.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${ACTION_COLORS[entry.action] ?? 'bg-muted text-muted-foreground'}`}>
                          {entry.action}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {entry.resource && (
                          <>
                            {entry.resource}
                            {entry.resourceId && (
                              <span className="font-mono ml-1 text-[10px]">
                                #{entry.resourceId.slice(0, 8)}
                              </span>
                            )}
                          </>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-muted-foreground">
                        {entry.actorId ? entry.actorId.slice(0, 8) + '…' : 'system'}
                      </td>
                      <td className="px-5 py-3 text-xs font-mono text-muted-foreground">
                        {entry.ipAddress ?? '—'}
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
