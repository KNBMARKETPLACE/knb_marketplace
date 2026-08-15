/**
 * KNB Marketplace — Drizzle ORM Schema
 *
 * Data ownership model:
 *   KNB owns: customer accounts, online orders, payments, product merchandising,
 *             promotions, reviews, wishlists, shipping config, audit logs.
 *   Sumundi owns: SKU, operational inventory, base price.
 *   cached_inventory is a READ-ONLY performance cache — never authoritative.
 *
 * All monetary values stored as DECIMAL(12,2) in the order's currency.
 * All IDs are UUID v4 strings (VARCHAR 36).
 * Timestamps are UTC.
 */

import {
  mysqlTable,
  varchar,
  text,
  boolean,
  int,
  decimal,
  datetime,
  json,
  mysqlEnum,
  index,
  uniqueIndex,
} from 'drizzle-orm/mysql-core';
import { sql } from 'drizzle-orm';

// ─────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────

const uuidPk = () => varchar('id', { length: 36 }).primaryKey().notNull();
const createdAt = () =>
  datetime('created_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`);
const updatedAt = () =>
  datetime('updated_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`);

// ─────────────────────────────────────────────
// 1. LOCALISATION & CONFIGURATION
// ─────────────────────────────────────────────

/**
 * Supported countries. iso_code is the ISO 3166-1 alpha-2 code (e.g. 'GH').
 * address_format_schema stores a JSON template describing the address fields
 * required for that country (e.g. whether a digital_address / GhanaPost GPS
 * field is shown).
 */
export const configCountries = mysqlTable('config_countries', {
  isoCode: varchar('iso_code', { length: 2 }).primaryKey().notNull(),
  name: varchar('name', { length: 100 }).notNull(),
  phoneCallingCode: varchar('phone_calling_code', { length: 8 }).notNull(),
  isActive: boolean('is_active').notNull().default(true),
  addressFormatSchema: json('address_format_schema'),
});

/**
 * Supported currencies. code is the ISO 4217 code (e.g. 'GHS').
 * exchange_rate_to_base is relative to GHS (the base currency).
 * Only one currency may have is_default = true.
 */
export const configCurrencies = mysqlTable('config_currencies', {
  code: varchar('code', { length: 3 }).primaryKey().notNull(),
  symbol: varchar('symbol', { length: 8 }).notNull(),
  exchangeRateToBase: decimal('exchange_rate_to_base', { precision: 12, scale: 4 })
    .notNull()
    .default('1.0000'),
  isDefault: boolean('is_default').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
});

/**
 * Delivery zones define geographic areas with a flat base delivery fee.
 * Zones are scoped to a country. Multiple zones per country are supported
 * to enable future per-region pricing.
 */
export const deliveryZones = mysqlTable(
  'delivery_zones',
  {
    id: uuidPk(),
    countryCode: varchar('country_code', { length: 2 })
      .notNull()
      .references(() => configCountries.isoCode),
    zoneName: varchar('zone_name', { length: 100 }).notNull(),
    baseFee: decimal('base_fee', { precision: 10, scale: 2 }).notNull().default('0.00'),
    estimatedDeliveryTime: varchar('estimated_delivery_time', { length: 100 }),
    isActive: boolean('is_active').notNull().default(true),
  },
  (t) => ({
    countryIdx: index('delivery_zones_country_idx').on(t.countryCode),
  })
);

// ─────────────────────────────────────────────
// 2. AUTHENTICATION & USERS
// ─────────────────────────────────────────────

/**
 * All human actors in the system — both staff/admin roles and customers.
 * Role determines access level. CUSTOMER is the default for public registration.
 * Privileged roles (OWNER, ORDER_MANAGER, etc.) are assigned by an OWNER only.
 *
 * password_hash: Argon2id preferred; bcrypt (cost ≥ 12) as fallback.
 * mfa_secret: TOTP secret (encrypted at rest). NULL when MFA not configured.
 * mfa_enabled: OWNER accounts must have this set to TRUE before accessing admin.
 *
 * NEVER log or return password_hash, mfa_secret in API responses.
 */
export const users = mysqlTable(
  'users',
  {
    id: uuidPk(),
    email: varchar('email', { length: 255 }).notNull().unique(),
    phone: varchar('phone', { length: 32 }),
    passwordHash: varchar('password_hash', { length: 255 }),
    role: mysqlEnum('role', [
      'OWNER',
      'ORDER_MANAGER',
      'MARKETING_MANAGER',
      'CUSTOMER_SUPPORT',
      'INVENTORY_VIEWER',
      'CUSTOMER',
    ])
      .notNull()
      .default('CUSTOMER'),
    isVerified: boolean('is_verified').notNull().default(false),
    /** TOTP secret — store encrypted, never in plaintext */
    mfaSecret: varchar('mfa_secret', { length: 255 }),
    mfaEnabled: boolean('mfa_enabled').notNull().default(false),
    /** Soft-delete / suspension flag */
    isActive: boolean('is_active').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    emailIdx: uniqueIndex('users_email_idx').on(t.email),
    roleIdx: index('users_role_idx').on(t.role),
  })
);

/**
 * Server-side sessions. The token stored in the httpOnly cookie is the
 * raw random value; session_token_hash is the SHA-256 hash stored here.
 * Never store the raw token in the database.
 */
export const sessions = mysqlTable(
  'sessions',
  {
    id: uuidPk(),
    userId: varchar('user_id', { length: 36 })
      .notNull()
      .references(() => users.id),
    sessionTokenHash: varchar('session_token_hash', { length: 255 }).notNull().unique(),
    expiresAt: datetime('expires_at').notNull(),
    ipAddress: varchar('ip_address', { length: 45 }),
    userAgent: varchar('user_agent', { length: 512 }),
    createdAt: createdAt(),
  },
  (t) => ({
    userIdx: index('sessions_user_idx').on(t.userId),
    tokenIdx: uniqueIndex('sessions_token_idx').on(t.sessionTokenHash),
    expiresIdx: index('sessions_expires_idx').on(t.expiresAt),
  })
);

/**
 * Email verification and password reset tokens.
 * Tokens are single-use and time-limited (15 min for password reset,
 * 24 hours for email verification). used_at is set on consumption.
 */
export const authTokens = mysqlTable(
  'auth_tokens',
  {
    id: uuidPk(),
    userId: varchar('user_id', { length: 36 })
      .notNull()
      .references(() => users.id),
    tokenHash: varchar('token_hash', { length: 255 }).notNull().unique(),
    type: mysqlEnum('type', ['EMAIL_VERIFICATION', 'PASSWORD_RESET']).notNull(),
    expiresAt: datetime('expires_at').notNull(),
    usedAt: datetime('used_at'),
    createdAt: createdAt(),
  },
  (t) => ({
    userIdx: index('auth_tokens_user_idx').on(t.userId),
    tokenIdx: uniqueIndex('auth_tokens_token_idx').on(t.tokenHash),
  })
);

/**
 * Delivery addresses for registered customers and guest orders.
 * user_id is nullable to support guest checkout addresses.
 * digital_address stores GhanaPost GPS format (e.g. "GA-123-4567").
 */
export const customerAddresses = mysqlTable(
  'customer_addresses',
  {
    id: uuidPk(),
    /** NULL for guest addresses (linked via order snapshot instead) */
    userId: varchar('user_id', { length: 36 }).references(() => users.id),
    recipientName: varchar('recipient_name', { length: 255 }).notNull(),
    phonePrimary: varchar('phone_primary', { length: 32 }).notNull(),
    phoneSecondary: varchar('phone_secondary', { length: 32 }),
    region: varchar('region', { length: 100 }).notNull(),
    city: varchar('city', { length: 100 }).notNull(),
    /** GhanaPost GPS digital address (e.g. GA-123-4567) */
    digitalAddress: varchar('digital_address', { length: 32 }),
    streetLandmarkDescription: text('street_landmark_description'),
    countryCode: varchar('country_code', { length: 2 })
      .notNull()
      .default('GH')
      .references(() => configCountries.isoCode),
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    userIdx: index('customer_addresses_user_idx').on(t.userId),
  })
);

// ─────────────────────────────────────────────
// 3. PRODUCTS & MERCHANDISING (KNB LAYER)
// ─────────────────────────────────────────────

/**
 * Product categories. Supports a single level of parent/child nesting.
 * slug is used in URLs (e.g. /shop/food-groceries).
 */
export const categories = mysqlTable(
  'categories',
  {
    id: uuidPk(),
    slug: varchar('slug', { length: 128 }).notNull().unique(),
    name: varchar('name', { length: 128 }).notNull(),
    parentId: varchar('parent_id', { length: 36 }),
    imageUrl: varchar('image_url', { length: 512 }),
    sortOrder: int('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    slugIdx: uniqueIndex('categories_slug_idx').on(t.slug),
  })
);

/**
 * KNB product record. This is the ONLINE MERCHANDISING layer.
 *
 * Sumundi owns: sku (primary integration key), sumundi_product_id, base_price.
 * KNB owns: title, slug, description, images, seo fields, visibility, featured.
 *
 * base_price_cache: read-only copy of Sumundi's price for display.
 *   It is NOT authoritative. Prices are re-verified server-side at checkout.
 * brand: informational, sourced from Sumundi or entered by admin.
 */
export const products = mysqlTable(
  'products',
  {
    id: uuidPk(),
    /** Primary integration key — must match Sumundi exactly */
    sku: varchar('sku', { length: 64 }).notNull().unique(),
    /** Sumundi's internal product identifier for API calls */
    sumundiProductId: varchar('sumundi_product_id', { length: 64 }),
    title: varchar('title', { length: 255 }).notNull(),
    brand: varchar('brand', { length: 128 }),
    slug: varchar('slug', { length: 255 }).notNull().unique(),
    description: text('description'),
    /** KNB SEO fields — owned by KNB, not Sumundi */
    seoTitle: varchar('seo_title', { length: 255 }),
    seoDescription: varchar('seo_description', { length: 512 }),
    /** KNB online merchandising controls */
    isVisible: boolean('is_visible').notNull().default(true),
    isFeatured: boolean('is_featured').notNull().default(false),
    /**
     * Cached Sumundi base price — display only.
     * Server ALWAYS re-fetches price from Sumundi at checkout.
     */
    basePriceCache: decimal('base_price_cache', { precision: 12, scale: 2 }),
    currencyCode: varchar('currency_code', { length: 3 })
      .notNull()
      .default('GHS')
      .references(() => configCurrencies.code),
    status: mysqlEnum('status', ['ACTIVE', 'DRAFT', 'ARCHIVED']).notNull().default('DRAFT'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    skuIdx: uniqueIndex('products_sku_idx').on(t.sku),
    slugIdx: uniqueIndex('products_slug_idx').on(t.slug),
    sumundiIdx: index('products_sumundi_idx').on(t.sumundiProductId),
    visibleIdx: index('products_visible_idx').on(t.isVisible, t.status),
  })
);

/**
 * Junction table linking products to categories.
 * A product may belong to multiple categories.
 */
export const productCategories = mysqlTable(
  'product_categories',
  {
    productId: varchar('product_id', { length: 36 })
      .notNull()
      .references(() => products.id),
    categoryId: varchar('category_id', { length: 36 })
      .notNull()
      .references(() => categories.id),
  },
  (t) => ({
    pk: uniqueIndex('product_categories_pk').on(t.productId, t.categoryId),
    categoryIdx: index('product_categories_category_idx').on(t.categoryId),
  })
);

/**
 * Product images hosted on KNB platform storage.
 * is_primary flags the main display image.
 */
export const productImages = mysqlTable(
  'product_images',
  {
    id: uuidPk(),
    productId: varchar('product_id', { length: 36 })
      .notNull()
      .references(() => products.id),
    imageUrl: varchar('image_url', { length: 512 }).notNull(),
    altText: varchar('alt_text', { length: 255 }),
    sortOrder: int('sort_order').notNull().default(0),
    isPrimary: boolean('is_primary').notNull().default(false),
  },
  (t) => ({
    productIdx: index('product_images_product_idx').on(t.productId),
  })
);

/**
 * KNB online promotional prices — layered ON TOP of the Sumundi base price.
 *
 * Pricing precedence (enforced server-side at checkout):
 *   1. If an active, non-expired promotion exists → use promotional_price
 *   2. Otherwise → use Sumundi base price (re-fetched from Sumundi API)
 *
 * KNB CANNOT permanently override the Sumundi base price.
 * Promotions are time-limited and KNB-owned.
 */
export const productPromotions = mysqlTable(
  'product_promotions',
  {
    id: uuidPk(),
    productId: varchar('product_id', { length: 36 })
      .notNull()
      .references(() => products.id),
    promotionalPrice: decimal('promotional_price', { precision: 12, scale: 2 }).notNull(),
    startDate: datetime('start_date').notNull(),
    endDate: datetime('end_date').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    productIdx: index('product_promotions_product_idx').on(t.productId),
    activeIdx: index('product_promotions_active_idx').on(t.isActive, t.startDate, t.endDate),
  })
);

/**
 * Inventory cache — READ-ONLY performance cache of Sumundi stock levels.
 *
 * ⚠️  THIS IS NOT AUTHORITATIVE INVENTORY.
 * ⚠️  Sumundi is the authoritative source. This cache is for display only
 *     (e.g. "In Stock" / "Low Stock" badges on product pages).
 * ⚠️  The checkout flow ALWAYS queries Sumundi live — never this cache.
 *
 * sync_status tracks the health of the last sync attempt.
 */
export const cachedInventory = mysqlTable('cached_inventory', {
  sku: varchar('sku', { length: 64 }).primaryKey().notNull(),
  /** Display-only quantity — not authoritative */
  cachedQuantity: int('cached_quantity').notNull().default(0),
  lowStockThreshold: int('low_stock_threshold').notNull().default(5),
  lastSyncedAt: datetime('last_synced_at'),
  syncStatus: mysqlEnum('sync_status', ['OK', 'STALE', 'ERROR']).notNull().default('STALE'),
});

// ─────────────────────────────────────────────
// 4. ORDERS, PAYMENTS & WEBHOOKS
// ─────────────────────────────────────────────

/**
 * Online orders placed through KNB Marketplace.
 *
 * user_id is NULL for guest orders. guest_email is stored for guest orders
 * and used for optional post-purchase account claim.
 *
 * shipping_address_snapshot: immutable JSON copy of the delivery address
 *   at the time of order. Stored separately from customer_addresses so that
 *   address changes do not retroactively alter historical orders.
 *
 * sumundi_order_ref: the reference ID returned by Sumundi after successful
 *   inventory sync. NULL until sync succeeds.
 *
 * idempotency_key: generated by KNB at order creation. Used to prevent
 *   duplicate Sumundi records on retry. Format: KNB-YYYYMMDD-XXXXXX.
 *
 * sync_status tracks the Sumundi synchronisation state:
 *   PENDING   → not yet attempted
 *   SYNCED    → successfully recorded in Sumundi
 *   FAILED    → all retry attempts exhausted — requires manual resolution
 *   RETRYING  → retry in progress
 */
export const orders = mysqlTable(
  'orders',
  {
    id: uuidPk(),
    /** Human-readable order number, e.g. KNB-20260815-000001 */
    orderNumber: varchar('order_number', { length: 32 }).notNull().unique(),
    /** NULL for guest orders */
    userId: varchar('user_id', { length: 36 }).references(() => users.id),
    /** Stored for guest orders and notification emails */
    guestEmail: varchar('guest_email', { length: 255 }),
    currencyCode: varchar('currency_code', { length: 3 })
      .notNull()
      .default('GHS')
      .references(() => configCurrencies.code),
    subtotalAmount: decimal('subtotal_amount', { precision: 12, scale: 2 }).notNull(),
    discountAmount: decimal('discount_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
    shippingAmount: decimal('shipping_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
    totalAmount: decimal('total_amount', { precision: 12, scale: 2 }).notNull(),
    status: mysqlEnum('status', [
      'AWAITING_PAYMENT',
      'CONFIRMED',
      'PROCESSING',
      'SHIPPED',
      'DELIVERED',
      'PAYMENT_FAILED',
      /** Stock could not be fulfilled after payment — requires admin resolution */
      'FULFILLMENT_REVIEW',
      'CANCELLED',
      'REFUNDED',
    ])
      .notNull()
      .default('AWAITING_PAYMENT'),
    /** Immutable snapshot of delivery address at time of order */
    shippingAddressSnapshot: json('shipping_address_snapshot').notNull(),
    /** Sumundi sale/transaction reference — NULL until sync succeeds */
    sumundiOrderRef: varchar('sumundi_order_ref', { length: 64 }),
    /** Sumundi sync state */
    syncStatus: mysqlEnum('sync_status', ['PENDING', 'SYNCED', 'RETRYING', 'FAILED'])
      .notNull()
      .default('PENDING'),
    syncAttempts: int('sync_attempts').notNull().default(0),
    lastSyncAt: datetime('last_sync_at'),
    syncError: text('sync_error'),
    /** Idempotency key prevents duplicate Sumundi records on retry */
    idempotencyKey: varchar('idempotency_key', { length: 64 }).notNull().unique(),
    /** Coupon applied to this order */
    couponId: varchar('coupon_id', { length: 36 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    userIdx: index('orders_user_idx').on(t.userId),
    statusIdx: index('orders_status_idx').on(t.status),
    syncIdx: index('orders_sync_idx').on(t.syncStatus),
    orderNumberIdx: uniqueIndex('orders_order_number_idx').on(t.orderNumber),
    idempotencyIdx: uniqueIndex('orders_idempotency_idx').on(t.idempotencyKey),
  })
);

/**
 * Individual line items within an order.
 * title_snapshot and unit_price are immutable copies at time of order —
 * product name or price changes do not affect historical order records.
 */
export const orderItems = mysqlTable(
  'order_items',
  {
    id: uuidPk(),
    orderId: varchar('order_id', { length: 36 })
      .notNull()
      .references(() => orders.id),
    productId: varchar('product_id', { length: 36 }).references(() => products.id),
    /** SKU stored directly — product may be archived but order record persists */
    sku: varchar('sku', { length: 64 }).notNull(),
    /** Immutable snapshot of product title at time of order */
    titleSnapshot: varchar('title_snapshot', { length: 255 }).notNull(),
    /** Immutable price at time of order (after promotions applied) */
    unitPrice: decimal('unit_price', { precision: 12, scale: 2 }).notNull(),
    quantity: int('quantity').notNull(),
    totalPrice: decimal('total_price', { precision: 12, scale: 2 }).notNull(),
  },
  (t) => ({
    orderIdx: index('order_items_order_idx').on(t.orderId),
    skuIdx: index('order_items_sku_idx').on(t.sku),
  })
);

/**
 * Tracks status transitions for an order.
 * Provides a full audit trail of every status change, who made it, and why.
 */
export const orderStatusHistory = mysqlTable(
  'order_status_history',
  {
    id: uuidPk(),
    orderId: varchar('order_id', { length: 36 })
      .notNull()
      .references(() => orders.id),
    status: varchar('status', { length: 64 }).notNull(),
    note: text('note'),
    changedBy: varchar('changed_by', { length: 36 }).references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => ({
    orderIdx: index('order_status_history_order_idx').on(t.orderId),
  })
);

/**
 * Payment transaction records.
 * One order may have multiple transactions (e.g. failed attempt then success).
 *
 * raw_response: full provider response stored for reconciliation.
 *   ⚠️  Must never contain card numbers, CVV, or raw secrets.
 *
 * provider: payment provider identifier (e.g. 'paystack', 'hubtel', 'mtn_momo').
 *   Not yet selected — field is VARCHAR to remain provider-agnostic.
 */
export const paymentTransactions = mysqlTable(
  'payment_transactions',
  {
    id: uuidPk(),
    orderId: varchar('order_id', { length: 36 })
      .notNull()
      .references(() => orders.id),
    provider: varchar('provider', { length: 32 }).notNull(),
    /** Provider's transaction reference */
    reference: varchar('reference', { length: 128 }).notNull().unique(),
    amount: decimal('amount', { precision: 12, scale: 2 }).notNull(),
    currency: varchar('currency', { length: 3 }).notNull().default('GHS'),
    status: mysqlEnum('status', ['INITIALIZED', 'PENDING', 'SUCCESS', 'FAILED', 'CANCELLED'])
      .notNull()
      .default('INITIALIZED'),
    /** Sanitised provider response — no card data, no secrets */
    rawResponse: json('raw_response'),
    createdAt: createdAt(),
    verifiedAt: datetime('verified_at'),
  },
  (t) => ({
    orderIdx: index('payment_transactions_order_idx').on(t.orderId),
    referenceIdx: uniqueIndex('payment_transactions_reference_idx').on(t.reference),
  })
);

/**
 * Incoming payment webhook events from the payment provider.
 *
 * event_id is the provider's unique event identifier — used as the
 * idempotency key to prevent duplicate processing of the same event.
 *
 * processed_at is set when the event has been successfully handled.
 * NULL means the event is pending or failed processing.
 */
export const paymentWebhookEvents = mysqlTable(
  'payment_webhook_events',
  {
    id: uuidPk(),
    /** Provider's unique event ID — idempotency key */
    eventId: varchar('event_id', { length: 128 }).notNull().unique(),
    provider: varchar('provider', { length: 32 }).notNull(),
    /** Full webhook payload — sanitised (no card data) */
    payload: json('payload').notNull(),
    processedAt: datetime('processed_at'),
    processingError: text('processing_error'),
    createdAt: createdAt(),
  },
  (t) => ({
    eventIdIdx: uniqueIndex('payment_webhook_events_event_id_idx').on(t.eventId),
    processedIdx: index('payment_webhook_events_processed_idx').on(t.processedAt),
  })
);

/**
 * Refund records. Each refund is linked to a payment transaction.
 * Refunds are initiated through the payment provider's API —
 * this table records the outcome for reconciliation.
 */
export const refunds = mysqlTable(
  'refunds',
  {
    id: uuidPk(),
    paymentTransactionId: varchar('payment_transaction_id', { length: 36 })
      .notNull()
      .references(() => paymentTransactions.id),
    amount: decimal('amount', { precision: 12, scale: 2 }).notNull(),
    reason: text('reason'),
    status: mysqlEnum('status', ['PENDING', 'SUCCESS', 'FAILED']).notNull().default('PENDING'),
    providerRef: varchar('provider_ref', { length: 128 }),
    initiatedBy: varchar('initiated_by', { length: 36 }).references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    transactionIdx: index('refunds_transaction_idx').on(t.paymentTransactionId),
  })
);

// ─────────────────────────────────────────────
// 5. PROMOTIONS & COUPONS
// ─────────────────────────────────────────────

/**
 * Discount coupons. Validated server-side at checkout — never trusted from
 * the browser. max_uses = NULL means unlimited.
 */
export const coupons = mysqlTable(
  'coupons',
  {
    id: uuidPk(),
    code: varchar('code', { length: 64 }).notNull().unique(),
    type: mysqlEnum('type', ['PERCENT', 'FIXED']).notNull(),
    value: decimal('value', { precision: 10, scale: 2 }).notNull(),
    minOrderAmount: decimal('min_order_amount', { precision: 12, scale: 2 }),
    maxUses: int('max_uses'),
    usesCount: int('uses_count').notNull().default(0),
    validFrom: datetime('valid_from').notNull(),
    validUntil: datetime('valid_until').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    codeIdx: uniqueIndex('coupons_code_idx').on(t.code),
    activeIdx: index('coupons_active_idx').on(t.isActive, t.validFrom, t.validUntil),
  })
);

/**
 * Records each coupon redemption. Prevents double-use per user.
 */
export const couponUsage = mysqlTable(
  'coupon_usage',
  {
    id: uuidPk(),
    couponId: varchar('coupon_id', { length: 36 })
      .notNull()
      .references(() => coupons.id),
    userId: varchar('user_id', { length: 36 }).references(() => users.id),
    orderId: varchar('order_id', { length: 36 })
      .notNull()
      .references(() => orders.id),
    usedAt: createdAt(),
  },
  (t) => ({
    couponIdx: index('coupon_usage_coupon_idx').on(t.couponId),
    userIdx: index('coupon_usage_user_idx').on(t.userId),
    orderIdx: uniqueIndex('coupon_usage_order_idx').on(t.orderId),
  })
);

// ─────────────────────────────────────────────
// 6. WISHLIST & REVIEWS
// ─────────────────────────────────────────────

export const wishlists = mysqlTable('wishlists', {
  id: uuidPk(),
  userId: varchar('user_id', { length: 36 })
    .notNull()
    .unique()
    .references(() => users.id),
  createdAt: createdAt(),
});

export const wishlistItems = mysqlTable(
  'wishlist_items',
  {
    id: uuidPk(),
    wishlistId: varchar('wishlist_id', { length: 36 })
      .notNull()
      .references(() => wishlists.id),
    productId: varchar('product_id', { length: 36 })
      .notNull()
      .references(() => products.id),
    addedAt: createdAt(),
  },
  (t) => ({
    wishlistIdx: index('wishlist_items_wishlist_idx').on(t.wishlistId),
    uniqueItem: uniqueIndex('wishlist_items_unique').on(t.wishlistId, t.productId),
  })
);

/**
 * Product reviews. is_approved controls public visibility — reviews are
 * moderated before display. order_id links the review to a verified purchase.
 */
export const reviews = mysqlTable(
  'reviews',
  {
    id: uuidPk(),
    productId: varchar('product_id', { length: 36 })
      .notNull()
      .references(() => products.id),
    userId: varchar('user_id', { length: 36 })
      .notNull()
      .references(() => users.id),
    /** Verified purchase link — review must be from a real order */
    orderId: varchar('order_id', { length: 36 }).references(() => orders.id),
    rating: int('rating').notNull(),
    title: varchar('title', { length: 255 }),
    body: text('body'),
    isApproved: boolean('is_approved').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    productIdx: index('reviews_product_idx').on(t.productId),
    userIdx: index('reviews_user_idx').on(t.userId),
    approvedIdx: index('reviews_approved_idx').on(t.isApproved),
  })
);

// ─────────────────────────────────────────────
// 7. NOTIFICATIONS
// ─────────────────────────────────────────────

/**
 * Outbound notification records (email, SMS).
 * payload stores the rendered content or template variables.
 * ⚠️  Must never store passwords, tokens, or payment secrets in payload.
 */
export const notifications = mysqlTable(
  'notifications',
  {
    id: uuidPk(),
    userId: varchar('user_id', { length: 36 }).references(() => users.id),
    /** For guest notifications where no user account exists */
    recipientEmail: varchar('recipient_email', { length: 255 }),
    recipientPhone: varchar('recipient_phone', { length: 32 }),
    type: varchar('type', { length: 64 }).notNull(),
    channel: mysqlEnum('channel', ['EMAIL', 'SMS']).notNull(),
    /** Sanitised payload — no secrets, no passwords, no tokens */
    payload: json('payload'),
    status: mysqlEnum('status', ['PENDING', 'SENT', 'FAILED']).notNull().default('PENDING'),
    sentAt: datetime('sent_at'),
    createdAt: createdAt(),
  },
  (t) => ({
    userIdx: index('notifications_user_idx').on(t.userId),
    statusIdx: index('notifications_status_idx').on(t.status),
  })
);

// ─────────────────────────────────────────────
// 8. SECURITY & AUDIT
// ─────────────────────────────────────────────

/**
 * Append-only audit log. Records every significant action in the system.
 *
 * ⚠️  diff (before/after snapshot) MUST be sanitised before storage:
 *     - Remove password_hash
 *     - Remove mfa_secret
 *     - Remove session_token_hash
 *     - Remove payment card data
 *     - Remove API keys / access tokens
 *     - Mask sensitive PII where not operationally required
 *
 * actor_id is NULL for system-initiated actions (e.g. scheduled sync jobs).
 * Audit logs are NEVER deleted by the application.
 * Retention is configurable at the infrastructure level.
 */
export const auditLogs = mysqlTable(
  'audit_logs',
  {
    id: uuidPk(),
    /** NULL for automated/system actions */
    actorId: varchar('actor_id', { length: 36 }),
    action: varchar('action', { length: 64 }).notNull(),
    resource: varchar('resource', { length: 64 }).notNull(),
    resourceId: varchar('resource_id', { length: 64 }),
    ipAddress: varchar('ip_address', { length: 45 }),
    /** Sanitised before/after diff — see sanitisation rules above */
    diff: json('diff'),
    createdAt: createdAt(),
  },
  (t) => ({
    actorIdx: index('audit_logs_actor_idx').on(t.actorId),
    resourceIdx: index('audit_logs_resource_idx').on(t.resource, t.resourceId),
    createdIdx: index('audit_logs_created_idx').on(t.createdAt),
  })
);

// ─────────────────────────────────────────────
// 9. INTEGRATION & SYNCHRONISATION
// ─────────────────────────────────────────────

/**
 * Maps KNB entities to their counterparts in external systems (Sumundi).
 * Provides a clean, queryable record of all cross-system identity links.
 *
 * Example:
 *   provider: 'sumundi'
 *   knb_entity_type: 'product'
 *   knb_entity_id: '<KNB product UUID>'
 *   external_id: '<Sumundi product ID>'
 *   external_ref: '<Sumundi SKU>'
 */
export const integrationMappings = mysqlTable(
  'integration_mappings',
  {
    id: uuidPk(),
    provider: varchar('provider', { length: 32 }).notNull(),
    knbEntityType: varchar('knb_entity_type', { length: 64 }).notNull(),
    knbEntityId: varchar('knb_entity_id', { length: 36 }).notNull(),
    externalId: varchar('external_id', { length: 128 }),
    externalRef: varchar('external_ref', { length: 128 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => ({
    entityIdx: uniqueIndex('integration_mappings_entity_idx').on(
      t.provider,
      t.knbEntityType,
      t.knbEntityId
    ),
    externalIdx: index('integration_mappings_external_idx').on(t.provider, t.externalId),
  })
);

/**
 * Records every synchronisation attempt between KNB and Sumundi.
 * Used for retry logic, debugging, and admin visibility into sync health.
 *
 * direction:
 *   INBOUND  → Sumundi → KNB (product/inventory sync)
 *   OUTBOUND → KNB → Sumundi (order/sale sync)
 */
export const syncAttempts = mysqlTable(
  'sync_attempts',
  {
    id: uuidPk(),
    entityType: varchar('entity_type', { length: 64 }).notNull(),
    entityId: varchar('entity_id', { length: 36 }).notNull(),
    direction: mysqlEnum('direction', ['INBOUND', 'OUTBOUND']).notNull(),
    status: mysqlEnum('status', ['SUCCESS', 'FAILED', 'RETRYING']).notNull(),
    attemptNumber: int('attempt_number').notNull().default(1),
    /** Sanitised error message — no secrets, no stack traces exposed to logs */
    error: text('error'),
    createdAt: createdAt(),
  },
  (t) => ({
    entityIdx: index('sync_attempts_entity_idx').on(t.entityType, t.entityId),
    statusIdx: index('sync_attempts_status_idx').on(t.status),
  })
);
