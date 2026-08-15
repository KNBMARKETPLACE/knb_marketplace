/**
 * KNB Marketplace — Product Detail Page
 * /products/:slug
 */

import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Helmet } from '@dr.pogodin/react-helmet';
import { ShoppingCart, ChevronLeft, Minus, Plus, ShoppingBag, CheckCircle, Truck, Shield } from 'lucide-react';
import { motion } from 'motion/react';
import { useCart } from '@/lib/cart-store';
import { fetchProduct, type ProductDetail } from '@/lib/api';

const STOCK_STYLES: Record<string, string> = {
  IN_STOCK:    'text-green-700 bg-green-100',
  LOW_STOCK:   'text-amber-700 bg-amber-100',
  OUT_OF_STOCK:'text-red-600 bg-red-100',
};

export default function ProductDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { addItem, items } = useCart();

  const [product, setProduct]     = useState<ProductDetail | null>(null);
  const [loading, setLoading]     = useState(true);
  const [notFound, setNotFound]   = useState(false);
  const [activeImg, setActiveImg] = useState(0);
  const [qty, setQty]             = useState(1);
  const [added, setAdded]         = useState(false);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    setNotFound(false);
    fetchProduct(slug)
      .then((p) => { setProduct(p); setActiveImg(0); })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [slug]);

  const inCart = product ? items.some((i) => i.productId === product.id) : false;
  const isOOS  = product?.stock.status === 'OUT_OF_STOCK';

  const handleAdd = () => {
    if (!product || isOOS) return;
    for (let i = 0; i < qty; i++) {
      addItem({
        productId: product.id,
        slug:      product.slug,
        title:     product.title,
        brand:     product.brand,
        imageUrl:  product.images[0]?.imageUrl ?? null,
        imageAlt:  product.images[0]?.altText ?? null,
        price:     product.price.amount,
        basePrice: product.price.baseAmount,
        isOnSale:  product.price.isOnSale,
      });
    }
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  };

  if (loading) {
    return (
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-10 animate-pulse">
          <div className="aspect-square rounded-2xl bg-muted" />
          <div className="space-y-4">
            <div className="h-6 bg-muted rounded w-1/3" />
            <div className="h-8 bg-muted rounded w-3/4" />
            <div className="h-10 bg-muted rounded w-1/4" />
            <div className="h-24 bg-muted rounded" />
          </div>
        </div>
      </main>
    );
  }

  if (notFound || !product) {
    return (
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-20 text-center">
        <Helmet><title>Product Not Found — KNB Marketplace</title></Helmet>
        <ShoppingBag className="h-16 w-16 text-muted-foreground/30 mx-auto mb-4" />
        <h1 className="text-xl font-semibold mb-2">Product not found</h1>
        <p className="text-muted-foreground mb-6">This product may no longer be available.</p>
        <Link to="/shop" className="text-primary hover:underline font-medium">
          ← Back to shop
        </Link>
      </main>
    );
  }

  const displayImages = product.images.length > 0
    ? product.images
    : product.image
      ? [{ id: 'main', imageUrl: product.image.url, altText: product.image.alt, isPrimary: true }]
      : [];

  return (
    <>
      <Helmet>
        <title>{product.seoTitle ?? `${product.title} — KNB Marketplace`}</title>
        <meta
          name="description"
          content={product.seoDescription ?? `Buy ${product.title} from KNB Marketplace. Authentic American products delivered in Ghana.`}
        />
        <link rel="canonical" href={`https://knbqt.com/products/${product.slug}`} />
      </Helmet>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm text-muted-foreground mb-6">
          <Link to="/" className="hover:text-foreground transition">Home</Link>
          <span>/</span>
          <Link to="/shop" className="hover:text-foreground transition">Shop</Link>
          {product.categories[0] && (
            <>
              <span>/</span>
              <Link
                to={`/shop?category=${product.categories[0].slug}`}
                className="hover:text-foreground transition"
              >
                {product.categories[0].name}
              </Link>
            </>
          )}
          <span>/</span>
          <span className="text-foreground font-medium truncate max-w-[200px]">{product.title}</span>
        </nav>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-10 lg:gap-16">

          {/* ── Image gallery ──────────────────────────────────────────────── */}
          <div className="space-y-3">
            {/* Main image */}
            <motion.div
              key={activeImg}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.2 }}
              className="aspect-square rounded-2xl bg-muted border border-border overflow-hidden flex items-center justify-center"
            >
              {displayImages[activeImg] ? (
                <img
                  src={displayImages[activeImg].imageUrl}
                  alt={displayImages[activeImg].altText ?? product.title}
                  className="h-full w-full object-contain p-6"
                  width={600}
                  height={600}
                  loading="eager"
                />
              ) : (
                <ShoppingBag className="h-24 w-24 text-muted-foreground/20" />
              )}
            </motion.div>

            {/* Thumbnails */}
            {displayImages.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {displayImages.map((img, idx) => (
                  <button
                    key={img.id}
                    onClick={() => setActiveImg(idx)}
                    className={`flex-shrink-0 h-16 w-16 rounded-lg border-2 overflow-hidden transition ${
                      idx === activeImg ? 'border-primary' : 'border-border hover:border-primary/40'
                    }`}
                    aria-label={`View image ${idx + 1}`}
                  >
                    <img
                      src={img.imageUrl}
                      alt={img.altText ?? ''}
                      className="h-full w-full object-contain p-1"
                      loading="lazy"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* ── Product info ───────────────────────────────────────────────── */}
          <div className="flex flex-col gap-5">
            {product.brand && (
              <p className="text-sm font-semibold text-muted-foreground uppercase tracking-widest">
                {product.brand}
              </p>
            )}

            <h1 className="text-2xl md:text-3xl font-bold text-foreground leading-tight">
              {product.title}
            </h1>

            {/* Price */}
            <div className="flex items-baseline gap-3">
              <span className="text-3xl font-bold text-primary">
                {product.price.formattedAmount}
              </span>
              {product.price.isOnSale && (
                <span className="text-lg text-muted-foreground line-through">
                  {product.price.formattedBaseAmount}
                </span>
              )}
              {product.price.isOnSale && (
                <span className="text-sm font-semibold text-white bg-primary px-2 py-0.5 rounded-full">
                  Sale
                </span>
              )}
            </div>

            {/* Stock */}
            <span className={`self-start text-xs font-semibold px-3 py-1 rounded-full ${STOCK_STYLES[product.stock.status] ?? ''}`}>
              {product.stock.label}
            </span>

            {/* Description */}
            {product.description && (
              <p className="text-sm text-muted-foreground leading-relaxed">
                {product.description}
              </p>
            )}

            {/* Meta */}
            {(product.weight || product.dimensions) && (
              <dl className="grid grid-cols-2 gap-2 text-sm">
                {product.weight && (
                  <>
                    <dt className="text-muted-foreground">Weight</dt>
                    <dd className="font-medium">{product.weight}</dd>
                  </>
                )}
                {product.dimensions && (
                  <>
                    <dt className="text-muted-foreground">Dimensions</dt>
                    <dd className="font-medium">{product.dimensions}</dd>
                  </>
                )}
              </dl>
            )}

            {/* Qty + Add to cart */}
            {!isOOS && (
              <div className="flex items-center gap-3">
                <div className="flex items-center border border-border rounded-xl overflow-hidden">
                  <button
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    className="flex items-center justify-center h-11 w-11 hover:bg-muted transition"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="px-4 text-base font-semibold min-w-[3rem] text-center">{qty}</span>
                  <button
                    onClick={() => setQty((q) => q + 1)}
                    className="flex items-center justify-center h-11 w-11 hover:bg-muted transition"
                    aria-label="Increase quantity"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                <button
                  onClick={handleAdd}
                  className={`flex-1 flex items-center justify-center gap-2 h-11 rounded-xl font-semibold text-sm transition ${
                    added
                      ? 'bg-green-600 text-white'
                      : inCart
                        ? 'bg-primary/10 text-primary border border-primary/30 hover:bg-primary hover:text-white'
                        : 'bg-primary text-white hover:bg-primary/90'
                  }`}
                >
                  {added ? (
                    <><CheckCircle className="h-4 w-4" /> Added to Cart</>
                  ) : (
                    <><ShoppingCart className="h-4 w-4" /> {inCart ? 'Add More' : 'Add to Cart'}</>
                  )}
                </button>
              </div>
            )}

            {isOOS && (
              <div className="h-11 flex items-center justify-center rounded-xl bg-muted text-muted-foreground text-sm font-medium">
                Currently Out of Stock
              </div>
            )}

            {/* Trust badges */}
            <div className="flex flex-col sm:flex-row gap-3 pt-2 border-t border-border">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Truck className="h-4 w-4 text-primary flex-shrink-0" />
                Delivery across Ghana
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Shield className="h-4 w-4 text-primary flex-shrink-0" />
                Authentic American products
              </div>
            </div>

            {/* Back link */}
            <Link
              to="/shop"
              className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition mt-2"
            >
              <ChevronLeft className="h-4 w-4" />
              Back to shop
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
