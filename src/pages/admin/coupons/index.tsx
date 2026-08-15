/**
 * KNB Admin — Promotions & Coupon Manager
 */

import { useState, useEffect } from 'react';
import { Helmet } from '@dr.pogodin/react-helmet';
import { Plus, X, Loader2, AlertCircle, CheckCircle } from 'lucide-react';
import {
  fetchCoupons,
  createCoupon,
  formatGHS,
  formatDate,
  type Coupon,
  type CreateCouponPayload,
} from '@/lib/admin-api';

// ── Create Coupon Modal ───────────────────────────────────────────────────────

function CreateCouponModal({
  onClose,
  onSuccess,
}: {
  onClose: () => void;
  onSuccess: () => void;
}) {
  const now = new Date();
  const nextMonth = new Date(now);
  nextMonth.setMonth(nextMonth.getMonth() + 1);

  const [form, setForm] = useState<{
    code: string;
    type: 'PERCENT' | 'FIXED';
    value: string;
    minOrderAmount: string;
    maxUses: string;
    validFrom: string;
    validUntil: string;
  }>({
    code: '',
    type: 'PERCENT',
    value: '',
    minOrderAmount: '',
    maxUses: '',
    validFrom: now.toISOString().slice(0, 16),
    validUntil: nextMonth.toISOString().slice(0, 16),
  });

  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!form.code.trim()) { setError('Code is required'); return; }
    if (!form.value || isNaN(parseFloat(form.value))) { setError('Discount value is required'); return; }

    const payload: CreateCouponPayload = {
      code: form.code.toUpperCase().trim(),
      type: form.type,
      value: parseFloat(form.value),
      validFrom: new Date(form.validFrom).toISOString(),
      validUntil: new Date(form.validUntil).toISOString(),
    };
    if (form.minOrderAmount) payload.minOrderAmount = parseFloat(form.minOrderAmount);
    if (form.maxUses) payload.maxUses = parseInt(form.maxUses, 10);

    setLoading(true);
    try {
      await createCoupon(payload);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create coupon');
    } finally {
      setLoading(false);
    }
  };

  const inputCls = "w-full h-10 px-3 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-background rounded-2xl shadow-2xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-base font-bold">Create Coupon</h2>
          <button onClick={onClose} className="h-8 w-8 flex items-center justify-center rounded-full hover:bg-muted transition">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Coupon code <span className="text-destructive">*</span></label>
            <input
              type="text"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              placeholder="e.g. SAVE10, WELCOME20"
              className={inputCls}
              maxLength={64}
            />
            <p className="text-xs text-muted-foreground mt-1">Uppercase letters, numbers, hyphens, underscores only.</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Discount type <span className="text-destructive">*</span></label>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as 'PERCENT' | 'FIXED' })}
                className={inputCls}
              >
                <option value="PERCENT">Percentage (%)</option>
                <option value="FIXED">Fixed amount (GH₵)</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">
                Value <span className="text-destructive">*</span>
                <span className="text-muted-foreground font-normal ml-1">
                  {form.type === 'PERCENT' ? '(%)' : '(GH₵)'}
                </span>
              </label>
              <input
                type="number"
                value={form.value}
                onChange={(e) => setForm({ ...form, value: e.target.value })}
                placeholder={form.type === 'PERCENT' ? '10' : '5.00'}
                min="0.01"
                max={form.type === 'PERCENT' ? 100 : undefined}
                step="0.01"
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Min order (GH₵)</label>
              <input
                type="number"
                value={form.minOrderAmount}
                onChange={(e) => setForm({ ...form, minOrderAmount: e.target.value })}
                placeholder="Optional"
                min="0"
                step="0.01"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Max uses</label>
              <input
                type="number"
                value={form.maxUses}
                onChange={(e) => setForm({ ...form, maxUses: e.target.value })}
                placeholder="Unlimited"
                min="1"
                step="1"
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Valid from <span className="text-destructive">*</span></label>
              <input
                type="datetime-local"
                value={form.validFrom}
                onChange={(e) => setForm({ ...form, validFrom: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Valid until <span className="text-destructive">*</span></label>
              <input
                type="datetime-local"
                value={form.validUntil}
                onChange={(e) => setForm({ ...form, validUntil: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>

          {error && (
            <p className="flex items-center gap-1.5 text-xs text-destructive">
              <AlertCircle className="h-3.5 w-3.5" />{error}
            </p>
          )}

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 h-10 rounded-xl border border-border text-sm font-medium hover:bg-muted transition">
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 flex items-center justify-center gap-2 h-10 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary/90 disabled:opacity-60 transition"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Create Coupon'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function AdminCouponsPage() {
  const [coupons, setCoupons]     = useState<Coupon[]>([]);
  const [loading, setLoading]     = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetchCoupons({ limit: 100 });
      setCoupons(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const now = new Date();
  const activeCoupons  = coupons.filter((c) => c.isActive && new Date(c.validUntil) > now);
  const expiredCoupons = coupons.filter((c) => !c.isActive || new Date(c.validUntil) <= now);

  const CouponTable = ({ items, title }: { items: Coupon[]; title: string }) => (
    <div className="bg-card border border-border rounded-2xl overflow-hidden">
      <div className="px-5 py-3 border-b border-border bg-muted/30">
        <h2 className="text-sm font-semibold">{title} <span className="text-muted-foreground font-normal">({items.length})</span></h2>
      </div>
      {items.length === 0 ? (
        <div className="py-10 text-center text-muted-foreground text-sm">None yet.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground">Code</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Discount</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Min Order</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Uses</th>
                <th className="text-right px-5 py-3 text-xs font-semibold text-muted-foreground">Expires</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((c) => (
                <tr key={c.id} className="hover:bg-muted/20 transition">
                  <td className="px-5 py-3">
                    <span className="font-mono text-xs font-bold bg-muted px-2 py-0.5 rounded">{c.code}</span>
                  </td>
                  <td className="px-4 py-3 font-semibold">
                    {c.type === 'PERCENT'
                      ? `${parseFloat(c.value)}% off`
                      : `${formatGHS(parseFloat(c.value))} off`}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground text-xs">
                    {c.minOrderAmount ? formatGHS(parseFloat(c.minOrderAmount)) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right text-xs">
                    {c.usedCount} / {c.maxUses ?? '∞'}
                  </td>
                  <td className="px-5 py-3 text-right text-xs text-muted-foreground whitespace-nowrap">
                    {formatDate(c.validUntil)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  return (
    <>
      <Helmet>
        <title>Coupons — KNB Admin</title>
        <meta name="description" content="KNB Marketplace admin — manage promotional coupons and discounts." />
        <link rel="canonical" href="https://knbqt.com/admin/coupons" />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      {showCreate && (
        <CreateCouponModal
          onClose={() => setShowCreate(false)}
          onSuccess={() => {
            setShowCreate(false);
            setSuccessMsg('Coupon created successfully.');
            setTimeout(() => setSuccessMsg(''), 3000);
            load();
          }}
        />
      )}

      <div className="px-5 py-6 max-w-7xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-xl font-bold text-foreground">Promotions & Coupons</h1>
            <p className="text-sm text-muted-foreground">{activeCoupons.length} active, {expiredCoupons.length} expired</p>
          </div>
          <div className="flex items-center gap-3">
            {successMsg && (
              <span className="flex items-center gap-1.5 text-xs text-green-700 bg-green-100 px-3 py-1.5 rounded-full">
                <CheckCircle className="h-3.5 w-3.5" />{successMsg}
              </span>
            )}
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary/90 transition"
            >
              <Plus className="h-4 w-4" />
              Create Coupon
            </button>
          </div>
        </div>

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-12 bg-muted rounded-2xl animate-pulse" />
            ))}
          </div>
        ) : (
          <>
            <CouponTable items={activeCoupons} title="Active Coupons" />
            {expiredCoupons.length > 0 && (
              <CouponTable items={expiredCoupons} title="Expired / Inactive" />
            )}
          </>
        )}
      </div>
    </>
  );
}
