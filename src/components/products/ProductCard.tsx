/**
 * KNB Marketplace — Product Card
 * Used in product grids across shop, category, and deals pages.
 */

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingCart, ShoppingBag, CheckCircle } from 'lucide-react';
import { useCart } from '@/lib/cart-store';
import { type ProductSummary } from '@/lib/api';

const STOCK_STYLES: Record<string, string> = {
  IN_STOCK:    'bg-green-100 text-green-700',
  LOW_STOCK:   'bg-amber-100 text-amber-700',
  OUT_OF_STOCK:'bg-red-100 text-red-600',
};

interface ProductCardProps {
  product: ProductSummary;
}

export default function ProductCard({ product }: ProductCardProps) {
  const { addItem, items } = useCart();
  const [added, setAdded] = useState(false);

  const inCart = items.some((i) => i.productId === product.id);
  const isOOS  = product.stock.status === 'OUT_OF_STOCK';

  const handleAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    if (isOOS) return;
    addItem({
      productId:  product.id,
      slug:       product.slug,
      title:      product.title,
      brand:      product.brand,
      imageUrl:   product.image?.url ?? null,
      imageAlt:   product.image?.alt ?? null,
      price:      product.price.amount,
      basePrice:  product.price.baseAmount,
      isOnSale:   product.price.isOnSale,
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 1800);
  };

  return (
    <Link
      to={`/products/${product.slug}`}
      className="group relative flex flex-col bg-card border border-border rounded-2xl overflow-hidden hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200"
    >
      {/* Sale badge */}
      {product.price.isOnSale && (
        <span className="absolute top-2.5 left-2.5 z-10 text-[10px] font-bold uppercase tracking-wide bg-primary text-white px-2 py-0.5 rounded-full">
          Sale
        </span>
      )}
      {product.isFeatured && !product.price.isOnSale && (
        <span className="absolute top-2.5 left-2.5 z-10 text-[10px] font-bold uppercase tracking-wide bg-secondary text-white px-2 py-0.5 rounded-full">
          Featured
        </span>
      )}

      {/* Image */}
      <div className="relative aspect-square bg-muted overflow-hidden">
        {product.image ? (
          <img
            src={product.image.url}
            alt={product.image.alt}
            className="h-full w-full object-contain p-3 group-hover:scale-105 transition-transform duration-300"
            loading="lazy"
            width={300}
            height={300}
          />
        ) : (
          <div className="h-full w-full flex items-center justify-center">
            <ShoppingBag className="h-12 w-12 text-muted-foreground/30" />
          </div>
        )}
      </div>

      {/* Body */}
      <div className="flex flex-col flex-1 p-3 gap-2">
        {product.brand && (
          <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">
            {product.brand}
          </p>
        )}
        <p className="text-sm font-semibold text-foreground leading-snug line-clamp-2 flex-1">
          {product.title}
        </p>

        {/* Price row */}
        <div className="flex items-baseline gap-1.5">
          <span className="text-base font-bold text-primary">
            {product.price.formattedAmount}
          </span>
          {product.price.isOnSale && (
            <span className="text-xs text-muted-foreground line-through">
              {product.price.formattedBaseAmount}
            </span>
          )}
        </div>

        {/* Stock badge */}
        <span className={`self-start text-[10px] font-semibold px-2 py-0.5 rounded-full ${STOCK_STYLES[product.stock.status] ?? ''}`}>
          {product.stock.label}
        </span>

        {/* Add to cart */}
        <button
          onClick={handleAdd}
          disabled={isOOS}
          className={`mt-1 flex items-center justify-center gap-1.5 w-full h-9 rounded-xl text-sm font-semibold transition
            ${isOOS
              ? 'bg-muted text-muted-foreground cursor-not-allowed'
              : added
                ? 'bg-green-600 text-white'
                : inCart
                  ? 'bg-primary/10 text-primary border border-primary/30 hover:bg-primary hover:text-white'
                  : 'bg-primary text-white hover:bg-primary/90'
            }`}
          aria-label={isOOS ? 'Out of stock' : `Add ${product.title} to cart`}
        >
          {added ? (
            <>
              <CheckCircle className="h-4 w-4" />
              Added
            </>
          ) : isOOS ? (
            'Out of Stock'
          ) : (
            <>
              <ShoppingCart className="h-4 w-4" />
              {inCart ? 'In Cart' : 'Add to Cart'}
            </>
          )}
        </button>
      </div>
    </Link>
  );
}
