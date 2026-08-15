/**
 * KNB Marketplace — Order Confirmation & Tracking
 * /orders/:id?email=...
 */

import { useState, useEffect } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { Helmet } from '@dr.pogodin/react-helmet';
import {
  CheckCircle,
  Clock,
  Package,
  Truck,
  Home,
  ShoppingBag,
  AlertCircle,
  MapPin,
  Receipt,
} from 'lucide-react';
import { fetchOrder, formatGHS, type OrderDetail } from '@/lib/api';

// ── Status tracker ────────────────────────────────────────────────────────────

const ORDER_STATUSES = [
  { key: 'AWAITING_PAYMENT', label: 'Payment Pending',  icon: Clock },
  { key: 'CONFIRMED',        label: 'Order Confirmed',  icon: CheckCircle },
  { key: 'PROCESSING',       label: 'Processing',       icon: Package },
  { key: 'SHIPPED',          label: 'Shipped',          icon: Truck },
  { key: 'DELIVERED',        label: 'Delivered',        icon: Home },
] as const;

const TERMINAL_STATUSES: Record<string, { label: string; color: string }> = {
  PAYMENT_FAILED:      { label: 'Payment Failed',      color: 'text-destructive' },
  CANCELLED:           { label: 'Cancelled',           color: 'text-muted-foreground' },
  REFUNDED:            { label: 'Refunded',            color: 'text-blue-600' },
  PARTIALLY_REFUNDED:  { label: 'Partially Refunded',  color: 'text-blue-500' },
  FULFILLMENT_REVIEW:  { label: 'Under Review',        color: 'text-amber-600' },
};

function StatusTracker({ status }: { status: string }) {
  const mainIdx = ORDER_STATUSES.findIndex((s) => s.key === status);
  const isTerminal = status in TERMINAL_STATUSES;

  if (isTerminal) {
    const t = TERMINAL_STATUSES[status]!;
    return (
      <div className={`flex items-center gap-2 text-sm font-semibold ${t.color}`}>
        <AlertCircle className="h-4 w-4" />
        {t.label}
      </div>
    );
  }

  return (
    <div className="w-full overflow-x-auto pb-2">
      <div className="flex items-center min-w-max gap-0">
        {ORDER_STATUSES.map((s, idx) => {
          const Icon = s.icon;
          const done    = idx < mainIdx;
          const current = idx === mainIdx;
          return (
            <div key={s.key} className="flex items-center">
              <div className="flex flex-col items-center gap-1.5">
                <div className={`h-9 w-9 rounded-full flex items-center justify-center border-2 transition ${
                  done    ? 'bg-green-600 border-green-600 text-white' :
                  current ? 'bg-primary border-primary text-white' :
                            'bg-background border-border text-muted-foreground'
                }`}>
                  <Icon className="h-4 w-4" />
                </div>
                <span className={`text-[11px] font-medium whitespace-nowrap ${
                  done || current ? 'text-foreground' : 'text-muted-foreground'
                }`}>
                  {s.label}
                </span>
              </div>
              {idx < ORDER_STATUSES.length - 1 && (
                <div className={`h-0.5 w-12 mx-1 mb-5 rounded-full transition ${
                  idx < mainIdx ? 'bg-green-500' : 'bg-border'
                }`} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const guestEmail = searchParams.get('email') ?? undefined;

  const [order, setOrder]     = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    fetchOrder(id, guestEmail)
      .then(setOrder)
      .catch((err) => setError(err instanceof Error ? err.message : 'Order not found'))
      .finally(() => setLoading(false));
  }, [id, guestEmail]);

  if (loading) {
    return (
      <main className="max-w-2xl mx-auto px-4 py-12 space-y-4 animate-pulse">
        <Helmet><title>Order — KNB Marketplace</title></Helmet>
        <div className="h-8 bg-muted rounded w-1/2" />
        <div className="h-24 bg-muted rounded-2xl" />
        <div className="h-48 bg-muted rounded-2xl" />
      </main>
    );
  }

  if (error || !order) {
    return (
      <main className="max-w-2xl mx-auto px-4 py-20 text-center">
        <Helmet><title>Order Not Found — KNB Marketplace</title></Helmet>
        <AlertCircle className="h-14 w-14 text-muted-foreground/30 mx-auto mb-4" />
        <h1 className="text-xl font-semibold mb-2">Order not found</h1>
        <p className="text-muted-foreground text-sm mb-6">{error || 'This order could not be found.'}</p>
        <Link to="/shop" className="text-primary hover:underline font-medium text-sm">
          ← Continue shopping
        </Link>
      </main>
    );
  }

  const addr = order.shippingAddressSnapshot as Record<string, string>;
  const isNewOrder = order.status === 'AWAITING_PAYMENT' || order.status === 'CONFIRMED';

  return (
    <>
      <Helmet>
        <title>Order {order.orderNumber} — KNB Marketplace</title>
        <meta name="description" content={`Track your KNB Marketplace order ${order.orderNumber}.`} />
        <link rel="canonical" href={`https://knbqt.com/orders/${order.id}`} />
        <meta name="robots" content="noindex" />
      </Helmet>

      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-8 space-y-6">

        {/* ── Header ──────────────────────────────────────────────────────── */}
        <div className="flex items-start gap-4">
          <div className={`h-12 w-12 rounded-full flex items-center justify-center flex-shrink-0 ${
            isNewOrder ? 'bg-green-100' : 'bg-primary/10'
          }`}>
            {isNewOrder
              ? <CheckCircle className="h-6 w-6 text-green-600" />
              : <Receipt className="h-6 w-6 text-primary" />
            }
          </div>
          <div>
            {isNewOrder && (
              <p className="text-sm font-semibold text-green-700 mb-0.5">Order placed successfully!</p>
            )}
            <h1 className="text-xl font-bold text-foreground">Order {order.orderNumber}</h1>
            <p className="text-sm text-muted-foreground">
              {new Date(order.createdAt).toLocaleDateString('en-GH', {
                year: 'numeric', month: 'long', day: 'numeric',
              })}
            </p>
          </div>
        </div>

        {/* ── Status tracker ──────────────────────────────────────────────── */}
        <div className="rounded-2xl border border-border p-5">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-4">
            Order status
          </h2>
          <StatusTracker status={order.status} />
        </div>

        {/* ── Line items ──────────────────────────────────────────────────── */}
        <div className="rounded-2xl border border-border overflow-hidden">
          <div className="bg-muted/50 px-4 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            Items ordered
          </div>
          <ul className="divide-y divide-border">
            {order.items.map((item, idx) => (
              <li key={idx} className="flex items-center gap-3 px-4 py-3">
                <div className="h-10 w-10 rounded-lg bg-muted flex-shrink-0 flex items-center justify-center">
                  <ShoppingBag className="h-5 w-5 text-muted-foreground/40" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{item.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.quantity} × {formatGHS(parseFloat(item.unitPrice))}
                  </p>
                </div>
                <span className="text-sm font-semibold flex-shrink-0">
                  {formatGHS(parseFloat(item.lineTotal))}
                </span>
              </li>
            ))}
          </ul>
          <div className="px-4 py-3 border-t border-border bg-muted/30 flex justify-between">
            <span className="font-bold text-sm">Total</span>
            <span className="font-bold text-primary">{formatGHS(parseFloat(order.totalAmount))}</span>
          </div>
        </div>

        {/* ── Delivery address ────────────────────────────────────────────── */}
        <div className="rounded-2xl border border-border p-4">
          <div className="flex items-center gap-2 mb-3">
            <MapPin className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold">Delivery address</h2>
          </div>
          <div className="text-sm text-muted-foreground space-y-0.5">
            {addr['city'] && addr['region'] && (
              <p className="font-medium text-foreground">{addr['city']}, {addr['region']}</p>
            )}
            {addr['digitalAddress'] && <p>{addr['digitalAddress']}</p>}
            {addr['streetLandmarkDescription'] && <p>{addr['streetLandmarkDescription']}</p>}
            {addr['recipientPhone'] && <p>{addr['recipientPhone']}</p>}
          </div>
        </div>

        {/* ── Payment info ────────────────────────────────────────────────── */}
        {order.payment && (
          <div className="rounded-2xl border border-border p-4">
            <div className="flex items-center gap-2 mb-3">
              <Receipt className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold">Payment</h2>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
              {order.payment.provider && (
                <>
                  <dt className="text-muted-foreground">Provider</dt>
                  <dd className="font-medium capitalize">{order.payment.provider}</dd>
                </>
              )}
              {order.payment.reference && (
                <>
                  <dt className="text-muted-foreground">Reference</dt>
                  <dd className="font-mono text-xs truncate">{order.payment.reference}</dd>
                </>
              )}
              {order.payment.status && (
                <>
                  <dt className="text-muted-foreground">Status</dt>
                  <dd className="font-medium">{order.payment.status}</dd>
                </>
              )}
            </dl>
          </div>
        )}

        {/* ── Actions ─────────────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row gap-3">
          <Link
            to="/shop"
            className="flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-primary text-white font-semibold text-sm hover:bg-primary/90 transition"
          >
            <ShoppingBag className="h-4 w-4" />
            Continue shopping
          </Link>
          <a
            href="tel:+233553630737"
            className="flex items-center justify-center gap-2 px-6 py-3 rounded-xl border border-border text-sm font-medium hover:bg-muted transition"
          >
            Need help? Call us
          </a>
        </div>
      </main>
    </>
  );
}
