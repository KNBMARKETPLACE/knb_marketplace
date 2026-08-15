/**
 * KNB Admin — Order Detail View
 * Includes: status updater, refund modal (OWNER only)
 */

import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Helmet } from '@dr.pogodin/react-helmet';
import {
  ChevronLeft,
  MapPin,
  Receipt,
  AlertCircle,
  Loader2,
  CheckCircle,
  X,
} from 'lucide-react';
import {
  fetchAdminOrder,
  updateOrderStatus,
  issueRefund,
  formatGHS,
  formatDateTime,
  type AdminOrderDetail,
} from '@/lib/admin-api';
import { useAdminUser } from '@/layouts/AdminLayout';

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

// Valid forward transitions
const NEXT_STATUSES: Record<string, string[]> = {
  CONFIRMED:  ['PROCESSING'],
  PROCESSING: ['SHIPPED'],
  SHIPPED:    ['DELIVERED'],
  FULFILLMENT_REVIEW: ['CONFIRMED', 'CANCELLED'],
};

// ── Refund Modal ──────────────────────────────────────────────────────────────

function RefundModal({
  order,
  onClose,
  onSuccess,
}: {
  order: AdminOrderDetail;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [amount, setAmount]   = useState('');
  const [reason, setReason]   = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');

  const maxAmount = parseFloat(order.totalAmount);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) { setError('Reason is required'); return; }
    const amt = amount ? parseFloat(amount) : undefined;
    if (amt !== undefined && (isNaN(amt) || amt <= 0 || amt > maxAmount)) {
      setError(`Amount must be between GH₵0.01 and ${formatGHS(maxAmount)}`);
      return;
    }
    setLoading(true);
    setError('');
    try {
      await issueRefund(order.id, { amount: amt, reason: reason.trim() });
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refund failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-background rounded-2xl shadow-2xl w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-base font-bold">Issue Refund</h2>
          <button onClick={onClose} className="h-8 w-8 flex items-center justify-center rounded-full hover:bg-muted transition">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">
              Refund amount (GH₵)
              <span className="text-muted-foreground font-normal ml-1">— leave blank for full refund ({formatGHS(maxAmount)})</span>
            </label>
            <input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={`Max ${formatGHS(maxAmount)}`}
              min="0.01"
              max={maxAmount}
              step="0.01"
              className="w-full h-10 px-3 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">
              Reason <span className="text-destructive">*</span>
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Customer requested cancellation, item out of stock…"
              rows={3}
              className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
            />
          </div>

          {error && (
            <p className="flex items-center gap-1.5 text-xs text-destructive">
              <AlertCircle className="h-3.5 w-3.5" />{error}
            </p>
          )}

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-10 rounded-xl border border-border text-sm font-medium hover:bg-muted transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 flex items-center justify-center gap-2 h-10 rounded-xl bg-destructive text-white text-sm font-semibold hover:bg-destructive/90 disabled:opacity-60 transition"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Issue Refund'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function AdminOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const user = useAdminUser();

  const [order, setOrder]         = useState<AdminOrderDetail | null>(null);
  const [loading, setLoading]     = useState(true);
  const [notFound, setNotFound]   = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [showRefund, setShowRefund] = useState(false);

  const load = async () => {
    if (!id) return;
    setLoading(true);
    try {
      setOrder(await fetchAdminOrder(id));
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id]);

  const handleStatusChange = async (newStatus: string) => {
    if (!order) return;
    setStatusLoading(true);
    setStatusMsg('');
    try {
      await updateOrderStatus(order.id, newStatus);
      setStatusMsg(`Status updated to ${newStatus.replace(/_/g, ' ')}`);
      await load();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setStatusLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="px-5 py-6 max-w-4xl mx-auto space-y-4 animate-pulse">
        <div className="h-6 bg-muted rounded w-1/3" />
        <div className="h-32 bg-muted rounded-2xl" />
        <div className="h-48 bg-muted rounded-2xl" />
      </div>
    );
  }

  if (notFound || !order) {
    return (
      <div className="px-5 py-20 text-center">
        <Helmet><title>Order Not Found — KNB Admin</title></Helmet>
        <p className="text-muted-foreground mb-4">Order not found.</p>
        <Link to="/admin/orders" className="text-primary hover:underline text-sm">← Back to orders</Link>
      </div>
    );
  }

  const addr = order.shippingAddressSnapshot;
  const nextStatuses = NEXT_STATUSES[order.status] ?? [];

  return (
    <>
      <Helmet>
        <title>Order {order.orderNumber} — KNB Admin</title>
        <meta name="description" content={`Admin view for order ${order.orderNumber}.`} />
        <link rel="canonical" href={`https://knbqt.com/admin/orders/${order.id}`} />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      {showRefund && (
        <RefundModal
          order={order}
          onClose={() => setShowRefund(false)}
          onSuccess={() => { setShowRefund(false); load(); }}
        />
      )}

      <div className="px-5 py-6 max-w-4xl mx-auto space-y-5">
        {/* Back + header */}
        <div className="flex items-start gap-4 flex-wrap">
          <Link
            to="/admin/orders"
            className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition mt-0.5"
          >
            <ChevronLeft className="h-4 w-4" />
            Orders
          </Link>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-xl font-bold">{order.orderNumber}</h1>
              <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${STATUS_STYLES[order.status] ?? 'bg-muted text-muted-foreground'}`}>
                {order.status.replace(/_/g, ' ')}
              </span>
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">{formatDateTime(order.createdAt)}</p>
          </div>
        </div>

        {/* Status actions */}
        {(nextStatuses.length > 0 || user.role === 'OWNER') && (
          <div className="bg-card border border-border rounded-2xl p-4 flex items-center gap-3 flex-wrap">
            <span className="text-sm font-medium text-foreground">Actions:</span>

            {nextStatuses.map((s) => (
              <button
                key={s}
                onClick={() => handleStatusChange(s)}
                disabled={statusLoading}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary/90 disabled:opacity-50 transition"
              >
                {statusLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                Mark as {s.replace(/_/g, ' ')}
              </button>
            ))}

            {user.role === 'OWNER' && !['REFUNDED', 'CANCELLED', 'PAYMENT_FAILED'].includes(order.status) && (
              <button
                onClick={() => setShowRefund(true)}
                className="px-4 py-2 rounded-xl border border-destructive text-destructive text-sm font-semibold hover:bg-destructive/10 transition"
              >
                Issue Refund
              </button>
            )}

            {statusMsg && (
              <span className="flex items-center gap-1.5 text-xs text-green-700 bg-green-100 px-3 py-1.5 rounded-full ml-auto">
                <CheckCircle className="h-3.5 w-3.5" />
                {statusMsg}
              </span>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Customer */}
          <div className="bg-card border border-border rounded-2xl p-4 space-y-2">
            <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Customer</h2>
            <p className="text-sm font-medium">{order.guestEmail ?? order.userId ?? 'Unknown'}</p>
            {order.guestEmail && <p className="text-xs text-muted-foreground">Guest checkout</p>}
          </div>

          {/* Delivery address */}
          <div className="bg-card border border-border rounded-2xl p-4 space-y-2">
            <div className="flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold">Delivery Address</h2>
            </div>
            <div className="text-sm text-muted-foreground space-y-0.5">
              {addr['city'] && addr['region'] && (
                <p className="font-medium text-foreground">{addr['city']}, {addr['region']}</p>
              )}
              {addr['digitalAddress'] && <p className="font-mono text-xs">{addr['digitalAddress']}</p>}
              {addr['streetLandmarkDescription'] && <p className="text-xs">{addr['streetLandmarkDescription']}</p>}
              {addr['recipientPhone'] && <p className="text-xs">{addr['recipientPhone']}</p>}
            </div>
          </div>
        </div>

        {/* Line items */}
        <div className="bg-card border border-border rounded-2xl overflow-hidden">
          <div className="px-5 py-3 border-b border-border bg-muted/30">
            <h2 className="text-sm font-semibold">Line Items</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground">Product</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Qty</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Unit Price</th>
                  <th className="text-right px-5 py-3 text-xs font-semibold text-muted-foreground">Line Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {order.items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-5 py-3 font-medium">{item.title}</td>
                    <td className="px-4 py-3 text-right text-muted-foreground">{item.quantity}</td>
                    <td className="px-4 py-3 text-right">{formatGHS(parseFloat(item.unitPrice))}</td>
                    <td className="px-5 py-3 text-right font-semibold">{formatGHS(parseFloat(item.lineTotal))}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-border bg-muted/30">
                  <td colSpan={3} className="px-5 py-3 text-right font-bold">Total</td>
                  <td className="px-5 py-3 text-right font-bold text-primary">
                    {formatGHS(parseFloat(order.totalAmount))}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Payment */}
        {order.payment && (
          <div className="bg-card border border-border rounded-2xl p-4">
            <div className="flex items-center gap-1.5 mb-3">
              <Receipt className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold">Payment</h2>
            </div>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
              {order.payment.provider && (
                <><dt className="text-muted-foreground">Provider</dt><dd className="font-medium capitalize">{order.payment.provider}</dd></>
              )}
              {order.payment.reference && (
                <><dt className="text-muted-foreground">Reference</dt><dd className="font-mono text-xs truncate">{order.payment.reference}</dd></>
              )}
              {order.payment.status && (
                <><dt className="text-muted-foreground">Status</dt><dd className="font-medium">{order.payment.status}</dd></>
              )}
              {order.payment.amount && (
                <><dt className="text-muted-foreground">Amount paid</dt><dd className="font-medium">{formatGHS(parseFloat(order.payment.amount))}</dd></>
              )}
              {order.payment.paidAt && (
                <><dt className="text-muted-foreground">Paid at</dt><dd>{formatDateTime(order.payment.paidAt)}</dd></>
              )}
            </dl>
          </div>
        )}
      </div>
    </>
  );
}
