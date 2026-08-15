/**
 * KNB Admin — Inventory & Sumundi Sync Console
 *
 * Features:
 *  - Live sync status panel: last synced timestamp, total SKUs, state indicator
 *  - "Sync with Sumundi Now" button with Idle / Syncing / Success / Error states
 *  - Raw payload paste modal (JSON or CSV) as a quick-fallback for instant updates
 *  - Product inventory table with stock badges and pricing
 */

import { useState, useEffect, useRef } from 'react';
import { Helmet } from '@dr.pogodin/react-helmet';
import {
  RefreshCw, Loader2, CheckCircle, AlertCircle, Package,
  Clock, X, Upload, ChevronDown, ChevronUp,
} from 'lucide-react';
import { fetchProducts } from '@/lib/api';
import {
  triggerSumundiSync,
  fetchSyncStatus,
  formatDateTime,
  type SyncStatus,
  type SyncBatchResult,
} from '@/lib/admin-api';
import type { ProductSummary } from '@/lib/api';

// ── Types ─────────────────────────────────────────────────────────────────────

type SyncState = 'idle' | 'syncing' | 'success' | 'error';

interface SyncItem {
  sumundi_product_id: string;
  sku: string;
  title: string;
  base_price: number;
  stock_quantity: number;
}

// ── CSV parser ────────────────────────────────────────────────────────────────

function parseCsvToItems(csv: string): SyncItem[] {
  const lines = csv.trim().split('\n').filter(Boolean);
  if (lines.length < 2) throw new Error('CSV must have a header row and at least one data row.');

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  const required = ['sumundi_product_id', 'sku', 'title', 'base_price', 'stock_quantity'];
  const missing = required.filter((r) => !headers.includes(r));
  if (missing.length > 0) throw new Error(`CSV missing required columns: ${missing.join(', ')}`);

  return lines.slice(1).map((line, i) => {
    const values = line.split(',').map((v) => v.trim().replace(/^"|"$/g, ''));
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => { row[h] = values[idx] ?? ''; });

    const base_price = parseFloat(row['base_price']);
    const stock_quantity = parseInt(row['stock_quantity'], 10);
    if (!row['sku']) throw new Error(`Row ${i + 2}: missing sku`);
    if (isNaN(base_price)) throw new Error(`Row ${i + 2}: invalid base_price "${row['base_price']}"`);
    if (isNaN(stock_quantity)) throw new Error(`Row ${i + 2}: invalid stock_quantity "${row['stock_quantity']}"`);

    return {
      sumundi_product_id: row['sumundi_product_id'],
      sku: row['sku'],
      title: row['title'],
      base_price,
      stock_quantity,
    };
  });
}

// ── Paste Modal ───────────────────────────────────────────────────────────────

function PasteModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (items: SyncItem[]) => void;
}) {
  const [format, setFormat]   = useState<'json' | 'csv'>('json');
  const [text, setText]       = useState('');
  const [error, setError]     = useState('');
  const [preview, setPreview] = useState<SyncItem[] | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { textareaRef.current?.focus(); }, []);

  const handleParse = () => {
    setError('');
    setPreview(null);
    try {
      let items: SyncItem[];
      if (format === 'json') {
        const parsed = JSON.parse(text);
        const arr = Array.isArray(parsed) ? parsed : parsed.items;
        if (!Array.isArray(arr)) throw new Error('Expected a JSON array or { items: [...] }');
        items = arr as SyncItem[];
      } else {
        items = parseCsvToItems(text);
      }
      if (items.length === 0) throw new Error('No items found in payload.');
      if (items.length > 500) throw new Error('Maximum 500 items per batch.');
      setPreview(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Parse error');
    }
  };

  const PLACEHOLDER_JSON = `[
  {
    "sumundi_product_id": "SUM-001",
    "sku": "TIDE-3KG",
    "title": "Tide Detergent 3kg",
    "base_price": 85.00,
    "stock_quantity": 42
  }
]`;

  const PLACEHOLDER_CSV = `sumundi_product_id,sku,title,base_price,stock_quantity
SUM-001,TIDE-3KG,Tide Detergent 3kg,85.00,42
SUM-002,COKE-330ML,Coca-Cola 330ml,4.50,200`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
      <div className="bg-background rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border flex-shrink-0">
          <div>
            <h2 className="text-base font-bold">Manual Payload Sync</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Paste a JSON array or CSV to instantly update inventory — no Sumundi connection required.
            </p>
          </div>
          <button
            onClick={onClose}
            className="h-8 w-8 flex items-center justify-center rounded-full hover:bg-muted transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {/* Format toggle */}
          <div className="flex gap-2">
            {(['json', 'csv'] as const).map((f) => (
              <button
                key={f}
                onClick={() => { setFormat(f); setPreview(null); setError(''); }}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold border transition ${
                  format === f
                    ? 'bg-primary text-white border-primary'
                    : 'bg-background text-muted-foreground border-border hover:border-primary/40'
                }`}
              >
                {f.toUpperCase()}
              </button>
            ))}
          </div>

          {/* Textarea */}
          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => { setText(e.target.value); setPreview(null); setError(''); }}
            placeholder={format === 'json' ? PLACEHOLDER_JSON : PLACEHOLDER_CSV}
            rows={10}
            className="w-full px-3 py-2.5 rounded-xl border border-border bg-muted/30 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
            spellCheck={false}
          />

          {/* Error */}
          {error && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-xs text-destructive">
              <AlertCircle className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Preview */}
          {preview && (
            <div className="rounded-xl border border-border overflow-hidden">
              <div className="px-4 py-2.5 bg-muted/30 border-b border-border flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">
                  Preview — {preview.length} item{preview.length !== 1 ? 's' : ''} parsed
                </span>
                <CheckCircle className="h-3.5 w-3.5 text-green-600" />
              </div>
              <div className="overflow-x-auto max-h-40">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left px-3 py-2 text-muted-foreground font-semibold">SKU</th>
                      <th className="text-left px-3 py-2 text-muted-foreground font-semibold">Title</th>
                      <th className="text-right px-3 py-2 text-muted-foreground font-semibold">Price</th>
                      <th className="text-right px-3 py-2 text-muted-foreground font-semibold">Qty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {preview.slice(0, 10).map((item) => (
                      <tr key={item.sku}>
                        <td className="px-3 py-1.5 font-mono">{item.sku}</td>
                        <td className="px-3 py-1.5 truncate max-w-[180px]">{item.title}</td>
                        <td className="px-3 py-1.5 text-right">GH₵ {item.base_price.toFixed(2)}</td>
                        <td className="px-3 py-1.5 text-right">{item.stock_quantity}</td>
                      </tr>
                    ))}
                    {preview.length > 10 && (
                      <tr>
                        <td colSpan={4} className="px-3 py-1.5 text-center text-muted-foreground">
                          …and {preview.length - 10} more
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-6 py-4 border-t border-border flex-shrink-0">
          <button
            onClick={onClose}
            className="flex-1 h-10 rounded-xl border border-border text-sm font-medium hover:bg-muted transition"
          >
            Cancel
          </button>
          {!preview ? (
            <button
              onClick={handleParse}
              disabled={!text.trim()}
              className="flex-1 flex items-center justify-center gap-2 h-10 rounded-xl bg-secondary text-white text-sm font-semibold hover:bg-secondary/90 disabled:opacity-50 transition"
            >
              Parse & Preview
            </button>
          ) : (
            <button
              onClick={() => onSubmit(preview)}
              className="flex-1 flex items-center justify-center gap-2 h-10 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary/90 transition"
            >
              <Upload className="h-4 w-4" />
              Apply {preview.length} item{preview.length !== 1 ? 's' : ''}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Sync Status Panel ─────────────────────────────────────────────────────────

const STATE_CONFIG: Record<SyncState, { label: string; dot: string; text: string }> = {
  idle:    { label: 'Idle',     dot: 'bg-gray-400',   text: 'text-muted-foreground' },
  syncing: { label: 'Syncing…', dot: 'bg-blue-500 animate-pulse', text: 'text-blue-600' },
  success: { label: 'Success',  dot: 'bg-green-500',  text: 'text-green-700' },
  error:   { label: 'Error',    dot: 'bg-red-500',    text: 'text-red-600' },
};

function SyncStatusPanel({
  status,
  syncState,
  lastResult,
  syncError,
}: {
  status: SyncStatus | null;
  syncState: SyncState;
  lastResult: SyncBatchResult | null;
  syncError: string;
}) {
  const cfg = STATE_CONFIG[syncState];

  return (
    <div className="bg-card border border-border rounded-2xl p-4">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-foreground">Sync Status</h2>
        <div className="flex items-center gap-1.5">
          <span className={`h-2 w-2 rounded-full ${cfg.dot}`} />
          <span className={`text-xs font-semibold ${cfg.text}`}>{cfg.label}</span>
        </div>
      </div>

      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-3 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground flex items-center gap-1">
            <Clock className="h-3 w-3" />Last synced
          </dt>
          <dd className="font-medium text-xs mt-0.5">
            {status?.lastSyncedAt ? formatDateTime(status.lastSyncedAt) : 'Never'}
          </dd>
        </div>

        <div>
          <dt className="text-xs text-muted-foreground">Total synced SKUs</dt>
          <dd className="font-bold text-lg leading-tight mt-0.5">
            {status?.totalSyncedSkus ?? '—'}
          </dd>
        </div>

        {lastResult && (
          <>
            <div>
              <dt className="text-xs text-muted-foreground">Last run</dt>
              <dd className="text-xs mt-0.5">
                <span className="text-green-700 font-semibold">{lastResult.synced} updated</span>
                {lastResult.created > 0 && (
                  <span className="text-blue-600 font-semibold ml-1.5">+{lastResult.created} new</span>
                )}
                {lastResult.errors.length > 0 && (
                  <span className="text-red-600 font-semibold ml-1.5">{lastResult.errors.length} errors</span>
                )}
              </dd>
            </div>
          </>
        )}

        {syncError && (
          <div className="col-span-2">
            <dt className="text-xs text-destructive flex items-center gap-1">
              <AlertCircle className="h-3 w-3" />Last error
            </dt>
            <dd className="text-xs text-destructive mt-0.5 break-words">{syncError}</dd>
          </div>
        )}

        {status?.lastErrorAt && !syncError && (
          <div>
            <dt className="text-xs text-muted-foreground">Last error at</dt>
            <dd className="text-xs text-red-600 mt-0.5">{formatDateTime(status.lastErrorAt)}</dd>
          </div>
        )}
      </dl>

      {lastResult?.errors && lastResult.errors.length > 0 && (
        <ErrorAccordion errors={lastResult.errors} />
      )}
    </div>
  );
}

function ErrorAccordion({ errors }: { errors: { sku: string; error: string }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3 border border-destructive/20 rounded-xl overflow-hidden">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between px-3 py-2 bg-destructive/5 text-xs font-semibold text-destructive hover:bg-destructive/10 transition"
      >
        <span>{errors.length} item{errors.length !== 1 ? 's' : ''} failed to sync</span>
        {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      </button>
      {open && (
        <div className="divide-y divide-border max-h-40 overflow-y-auto">
          {errors.map((e) => (
            <div key={e.sku} className="px-3 py-2 text-xs">
              <span className="font-mono font-semibold">{e.sku}</span>
              <span className="text-muted-foreground ml-2">{e.error}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Stock styles ──────────────────────────────────────────────────────────────

const STOCK_STYLES: Record<string, string> = {
  IN_STOCK:    'bg-green-100 text-green-700',
  LOW_STOCK:   'bg-amber-100 text-amber-700',
  OUT_OF_STOCK:'bg-red-100 text-red-600',
};

// ── Main page ─────────────────────────────────────────────────────────────────

export default function AdminInventoryPage() {
  const [products, setProducts]       = useState<ProductSummary[]>([]);
  const [loading, setLoading]         = useState(true);
  const [syncState, setSyncState]     = useState<SyncState>('idle');
  const [syncStatus, setSyncStatus]   = useState<SyncStatus | null>(null);
  const [lastResult, setLastResult]   = useState<SyncBatchResult | null>(null);
  const [syncError, setSyncError]     = useState('');
  const [showPaste, setShowPaste]     = useState(false);

  const loadProducts = async () => {
    setLoading(true);
    try {
      const res = await fetchProducts({ limit: 100, sort: 'newest' });
      setProducts(res.products);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const loadStatus = async () => {
    try {
      setSyncStatus(await fetchSyncStatus());
    } catch {
      // non-fatal — status panel shows stale data
    }
  };

  useEffect(() => {
    loadProducts();
    loadStatus();
  }, []);

  const runSync = async (items?: { items: unknown[] }) => {
    setSyncState('syncing');
    setSyncError('');
    setLastResult(null);
    try {
      const res = await triggerSumundiSync(items);
      setLastResult(res);
      setSyncState(res.errors.length > 0 ? 'error' : 'success');
      await Promise.all([loadProducts(), loadStatus()]);
      // Auto-reset to idle after 8 s
      setTimeout(() => setSyncState('idle'), 8000);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Sync failed');
      setSyncState('error');
    }
  };

  const handlePasteSubmit = async (items: SyncItem[]) => {
    setShowPaste(false);
    await runSync({ items });
  };

  const lowStockCount = products.filter((p) => p.stock.status === 'LOW_STOCK').length;
  const oosCount      = products.filter((p) => p.stock.status === 'OUT_OF_STOCK').length;

  return (
    <>
      <Helmet>
        <title>Inventory — KNB Admin</title>
        <meta name="description" content="KNB Marketplace admin — live inventory and Sumundi sync console." />
        <link rel="canonical" href="https://knbqt.com/admin/inventory" />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      {showPaste && (
        <PasteModal
          onClose={() => setShowPaste(false)}
          onSubmit={handlePasteSubmit}
        />
      )}

      <div className="px-5 py-6 max-w-7xl mx-auto space-y-5">
        {/* Page header */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-xl font-bold text-foreground">Inventory & Sumundi Sync</h1>
            <p className="text-sm text-muted-foreground">
              {products.length} products — {lowStockCount} low stock, {oosCount} out of stock
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setShowPaste(true)}
              disabled={syncState === 'syncing'}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border text-sm font-medium hover:bg-muted disabled:opacity-50 transition"
            >
              <Upload className="h-4 w-4" />
              Paste Payload
            </button>
            <button
              onClick={() => runSync()}
              disabled={syncState === 'syncing'}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary/90 disabled:opacity-50 transition"
            >
              {syncState === 'syncing'
                ? <Loader2 className="h-4 w-4 animate-spin" />
                : syncState === 'success'
                ? <CheckCircle className="h-4 w-4" />
                : syncState === 'error'
                ? <AlertCircle className="h-4 w-4" />
                : <RefreshCw className="h-4 w-4" />}
              {syncState === 'syncing' ? 'Syncing…'
                : syncState === 'success' ? 'Synced!'
                : syncState === 'error' ? 'Sync Failed'
                : 'Sync with Sumundi Now'}
            </button>
          </div>
        </div>

        {/* Sync status panel */}
        <SyncStatusPanel
          status={syncStatus}
          syncState={syncState}
          lastResult={lastResult}
          syncError={syncError}
        />

        {/* Summary cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            { label: 'Total Products', value: products.length, color: 'bg-blue-100 text-blue-700' },
            { label: 'Low Stock',      value: lowStockCount,   color: 'bg-amber-100 text-amber-700' },
            { label: 'Out of Stock',   value: oosCount,        color: 'bg-red-100 text-red-600' },
          ].map((card) => (
            <div key={card.label} className="bg-card border border-border rounded-2xl p-4 flex items-center gap-3">
              <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${card.color}`}>
                <Package className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{card.label}</p>
                <p className="text-2xl font-bold">{card.value}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Inventory table */}
        <div className="bg-card border border-border rounded-2xl overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="h-10 bg-muted rounded-xl animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30">
                    <th className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground">Product</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Brand</th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Stock Status</th>
                    <th className="text-right px-5 py-3 text-xs font-semibold text-muted-foreground">Price (GH₵)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {products.map((p) => (
                    <tr key={p.id} className="hover:bg-muted/20 transition">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          {p.image ? (
                            <img
                              src={p.image.url}
                              alt={p.image.alt}
                              className="h-8 w-8 rounded-lg object-contain bg-muted flex-shrink-0"
                              loading="lazy"
                              width={32}
                              height={32}
                            />
                          ) : (
                            <div className="h-8 w-8 rounded-lg bg-muted flex-shrink-0" />
                          )}
                          <span className="font-medium text-sm">{p.title}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{p.brand ?? '—'}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full ${STOCK_STYLES[p.stock.status] ?? ''}`}>
                          {p.stock.label}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right font-semibold">
                        {p.price.formattedAmount}
                        {p.price.isOnSale && (
                          <span className="ml-1.5 text-xs text-muted-foreground line-through">
                            {p.price.formattedBaseAmount}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <p className="text-xs text-muted-foreground text-center">
          Stock data is sourced from Sumundi POS. Use "Sync with Sumundi Now" to pull the latest inventory,
          or "Paste Payload" to apply a manual JSON/CSV batch instantly.
        </p>
      </div>
    </>
  );
}
