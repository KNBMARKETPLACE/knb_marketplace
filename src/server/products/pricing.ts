/**
 * KNB Marketplace — Pricing Precedence Engine
 *
 * Pricing rules (enforced server-side — never trust browser):
 *   1. If an active, non-expired promotion exists in product_promotions
 *      → current_price = promotional_price, is_on_sale = true
 *   2. Otherwise
 *      → current_price = base_price_cache, is_on_sale = false
 *
 * Inventory badge resolution (display only — NOT authoritative):
 *   quantity > 5         → IN_STOCK
 *   quantity 1–5         → LOW_STOCK
 *   quantity ≤ 0         → OUT_OF_STOCK
 *   no cache row         → UNKNOWN (treat as IN_STOCK in UI)
 */

export type StockStatus = 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'UNKNOWN';

export interface ResolvedPrice {
  currentPrice: string;       // GHS decimal string, e.g. "45.00"
  regularPrice: string | null; // non-null only when on sale
  isOnSale: boolean;
  currencyCode: string;
}

export interface ActivePromotion {
  promotionalPrice: string;
  startDate: Date;
  endDate: Date;
  isActive: boolean;
}

/**
 * Resolve the display price for a product.
 * Pass all promotions for the product — this function picks the active one.
 * basePriceCache may be null if Sumundi has never synced this product.
 */
export function resolvePrice(
  basePriceCache: string | null,
  currencyCode: string,
  promotions: ActivePromotion[],
  now: Date = new Date()
): ResolvedPrice {
  const base = basePriceCache ?? '0.00';

  // Find the first active, non-expired promotion
  const activePromo = promotions.find(
    (p) =>
      p.isActive &&
      now >= p.startDate &&
      now <= p.endDate
  );

  if (activePromo) {
    return {
      currentPrice: activePromo.promotionalPrice,
      regularPrice: base,
      isOnSale: true,
      currencyCode,
    };
  }

  return {
    currentPrice: base,
    regularPrice: null,
    isOnSale: false,
    currencyCode,
  };
}

/**
 * Resolve the stock status badge from the cached_inventory quantity.
 * This is display-only — checkout always re-verifies with Sumundi.
 */
export function resolveStockStatus(
  cachedQuantity: number | null | undefined,
  lowStockThreshold: number = 5
): StockStatus {
  if (cachedQuantity === null || cachedQuantity === undefined) return 'UNKNOWN';
  if (cachedQuantity <= 0) return 'OUT_OF_STOCK';
  if (cachedQuantity <= lowStockThreshold) return 'LOW_STOCK';
  return 'IN_STOCK';
}

/**
 * Format a stock status into a human-readable label for API responses.
 */
export function stockStatusLabel(status: StockStatus): string {
  switch (status) {
    case 'IN_STOCK':    return 'In Stock';
    case 'LOW_STOCK':   return 'Low Stock';
    case 'OUT_OF_STOCK': return 'Out of Stock';
    case 'UNKNOWN':     return 'In Stock'; // default to available in UI
  }
}
