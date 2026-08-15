/**
 * KNB Marketplace — Shop / Browse Page
 * /shop?category=...&q=...&sort=...&page=...
 */

import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Helmet } from '@dr.pogodin/react-helmet';
import { Search, SlidersHorizontal, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { motion } from 'motion/react';
import ProductCard from '@/components/products/ProductCard';
import {
  fetchCategories,
  fetchProducts,
  type Category,
  type ProductSummary,
  type Pagination,
} from '@/lib/api';

const SORT_OPTIONS = [
  { value: 'featured',   label: 'Featured' },
  { value: 'newest',     label: 'Newest' },
  { value: 'price_asc',  label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
] as const;

type SortValue = typeof SORT_OPTIONS[number]['value'];

const fadeUp = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.35, ease: 'easeOut' as const } },
} as const;

const stagger = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.05 } },
} as const;

export default function ShopPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const categoryParam = searchParams.get('category') ?? '';
  const searchParam   = searchParams.get('q') ?? '';
  const sortParam     = (searchParams.get('sort') ?? 'featured') as SortValue;
  const pageParam     = parseInt(searchParams.get('page') ?? '1', 10);

  const [categories, setCategories]   = useState<Category[]>([]);
  const [products, setProducts]       = useState<ProductSummary[]>([]);
  const [pagination, setPagination]   = useState<Pagination | null>(null);
  const [loading, setLoading]         = useState(true);
  const [searchInput, setSearchInput] = useState(searchParam);

  // Load categories once
  useEffect(() => {
    fetchCategories().then(setCategories).catch(console.error);
  }, []);

  // Load products on param change
  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchProducts({
        category: categoryParam || undefined,
        search:   searchParam   || undefined,
        sort:     sortParam,
        page:     pageParam,
        limit:    24,
      });
      setProducts(res.products);
      setPagination(res.pagination);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [categoryParam, searchParam, sortParam, pageParam]);

  useEffect(() => { loadProducts(); }, [loadProducts]);

  // Sync search input with URL param
  useEffect(() => { setSearchInput(searchParam); }, [searchParam]);

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== 'page') next.delete('page');
    setSearchParams(next);
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    updateParam('q', searchInput.trim());
  };

  const clearFilters = () => {
    setSearchParams(new URLSearchParams());
    setSearchInput('');
  };

  const hasFilters = !!(categoryParam || searchParam);

  const activeCategory = categories.find((c) => c.slug === categoryParam);
  const pageTitle = activeCategory
    ? `${activeCategory.name} — KNB Marketplace`
    : searchParam
      ? `Search: "${searchParam}" — KNB Marketplace`
      : 'Shop American Groceries — KNB Marketplace';

  return (
    <>
      <Helmet>
        <title>{pageTitle}</title>
        <meta
          name="description"
          content="Browse authentic American groceries, beverages, household products and personal care items delivered in Ghana."
        />
        <link rel="canonical" href={`https://knbqt.com/shop`} />
      </Helmet>

      <main>
        {/* ── Page header ──────────────────────────────────────────────────── */}
        <section className="bg-secondary text-white py-10 px-6">
          <div className="max-w-7xl mx-auto">
            <h1 className="text-2xl md:text-3xl font-bold mb-1">
              {activeCategory ? activeCategory.name : searchParam ? `Results for "${searchParam}"` : 'Shop All Products'}
            </h1>
            <p className="text-white/60 text-sm">
              {pagination ? `${pagination.total} product${pagination.total !== 1 ? 's' : ''}` : 'Loading…'}
            </p>
          </div>
        </section>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">

          {/* ── Toolbar ──────────────────────────────────────────────────────── */}
          <div className="flex flex-col sm:flex-row gap-3 mb-6">
            {/* Search */}
            <form onSubmit={handleSearch} className="flex-1 flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search products…"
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

            {/* Sort */}
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-muted-foreground flex-shrink-0" />
              <select
                value={sortParam}
                onChange={(e) => updateParam('sort', e.target.value)}
                className="h-10 px-3 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              >
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
          </div>

          {/* ── Category pills ────────────────────────────────────────────────── */}
          {categories.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-6">
              <button
                onClick={() => updateParam('category', '')}
                className={`px-4 py-1.5 rounded-full text-sm font-medium transition border ${
                  !categoryParam
                    ? 'bg-primary text-white border-primary'
                    : 'bg-background text-foreground border-border hover:border-primary/50'
                }`}
              >
                All
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.slug}
                  onClick={() => updateParam('category', cat.slug)}
                  className={`px-4 py-1.5 rounded-full text-sm font-medium transition border ${
                    categoryParam === cat.slug
                      ? 'bg-primary text-white border-primary'
                      : 'bg-background text-foreground border-border hover:border-primary/50'
                  }`}
                >
                  {cat.name}
                  <span className="ml-1.5 text-[11px] opacity-60">({cat.productCount})</span>
                </button>
              ))}
              {hasFilters && (
                <button
                  onClick={clearFilters}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-full text-sm text-muted-foreground border border-border hover:border-destructive hover:text-destructive transition"
                >
                  <X className="h-3 w-3" />
                  Clear
                </button>
              )}
            </div>
          )}

          {/* ── Product grid ──────────────────────────────────────────────────── */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="rounded-2xl bg-muted animate-pulse aspect-[3/4]" />
              ))}
            </div>
          ) : products.length === 0 ? (
            <div className="text-center py-20">
              <p className="text-muted-foreground text-lg mb-2">No products found.</p>
              <button onClick={clearFilters} className="text-primary text-sm hover:underline">
                Clear filters
              </button>
            </div>
          ) : (
            <motion.div
              key={`${categoryParam}-${searchParam}-${sortParam}-${pageParam}`}
              variants={stagger}
              initial="hidden"
              animate="visible"
              className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4"
            >
              {products.map((product) => (
                <motion.div key={product.id} variants={fadeUp}>
                  <ProductCard product={product} />
                </motion.div>
              ))}
            </motion.div>
          )}

          {/* ── Pagination ────────────────────────────────────────────────────── */}
          {pagination && pagination.totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 mt-10">
              <button
                disabled={pageParam <= 1}
                onClick={() => updateParam('page', String(pageParam - 1))}
                className="flex items-center justify-center h-9 w-9 rounded-lg border border-border hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition"
                aria-label="Previous page"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              {Array.from({ length: pagination.totalPages }, (_, i) => i + 1)
                .filter((p) => Math.abs(p - pageParam) <= 2 || p === 1 || p === pagination.totalPages)
                .map((p, idx, arr) => (
                  <>
                    {idx > 0 && arr[idx - 1] !== p - 1 && (
                      <span key={`ellipsis-${p}`} className="text-muted-foreground px-1">…</span>
                    )}
                    <button
                      key={p}
                      onClick={() => updateParam('page', String(p))}
                      className={`h-9 w-9 rounded-lg text-sm font-medium transition ${
                        p === pageParam
                          ? 'bg-primary text-white'
                          : 'border border-border hover:bg-muted'
                      }`}
                    >
                      {p}
                    </button>
                  </>
                ))}

              <button
                disabled={pageParam >= pagination.totalPages}
                onClick={() => updateParam('page', String(pageParam + 1))}
                className="flex items-center justify-center h-9 w-9 rounded-lg border border-border hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition"
                aria-label="Next page"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
