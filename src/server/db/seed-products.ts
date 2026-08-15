/**
 * KNB Marketplace — Product Seed Script
 *
 * Seeds sample products mapped to Ghanaian supermarket categories.
 * Simulates a Sumundi sync-batch ingestion followed by KNB merchandising.
 *
 * Run: npm run db:seed-products
 *
 * ⚠️  DEV/STAGING ONLY — never run in production against live data.
 */

import { db } from './client.js';
import {
  products,
  categories,
  productCategories,
  productImages,
  productPromotions,
  cachedInventory,
  integrationMappings,
} from './schema.js';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'crypto';

console.log('🛒 KNB Marketplace — seeding product catalog...\n');
console.log('⚠️  DEV/STAGING ONLY — never run in production\n');

// ── Fetch category IDs ────────────────────────────────────────────────────────
const catRows = await db
  .select({ id: categories.id, slug: categories.slug })
  .from(categories)
  .where(eq(categories.isActive, true));

const catMap = new Map(catRows.map((c) => [c.slug, c.id]));

const foodId = catMap.get('food-groceries');
const bevId = catMap.get('beverages');
const careId = catMap.get('personal-care');
const householdId = catMap.get('household');

if (!foodId || !bevId || !careId || !householdId) {
  console.error('❌ Required categories not found. Run npm run db:seed first.');
  process.exit(1);
}

// ── Product definitions ───────────────────────────────────────────────────────
// Simulates what Sumundi would send in a sync-batch, plus KNB merchandising data

const productDefs = [
  // ── Food & Groceries ──────────────────────────────────────────────────────
  {
    sku: 'CAMP-TOMS-400G',
    sumundiProductId: 'SUM-10001',
    title: "Campbell's Tomato Soup",
    brand: "Campbell's",
    slug: 'campbells-tomato-soup-400g',
    description: "Classic American tomato soup. Rich, smooth, and ready in minutes. A pantry staple loved by families across Ghana. 400g can.",
    seoTitle: "Campbell's Tomato Soup 400g | KNB Marketplace Ghana",
    seoDescription: "Buy Campbell's Tomato Soup 400g online in Ghana. Delivered to your door from KNB Marketplace.",
    basePrice: 28.50,
    stockQty: 142,
    categoryIds: ['food-groceries'],
    isFeatured: false,
    imageUrl: '/airo-assets/images/products/campbell-soup',
    promoPrice: null,
  },
  {
    sku: 'HEINZ-KTCH-570G',
    sumundiProductId: 'SUM-10002',
    title: "Heinz Tomato Ketchup",
    brand: "Heinz",
    slug: 'heinz-tomato-ketchup-570g',
    description: "The world's favourite ketchup. Made from sun-ripened tomatoes with a perfectly balanced sweet and tangy flavour. 570g squeeze bottle.",
    seoTitle: "Heinz Tomato Ketchup 570g | KNB Marketplace Ghana",
    seoDescription: "Heinz Tomato Ketchup 570g available for delivery in Ghana. Order from KNB Marketplace.",
    basePrice: 35.00,
    stockQty: 89,
    categoryIds: ['food-groceries'],
    isFeatured: false,
    imageUrl: '/airo-assets/images/products/heinz-ketchup',
    promoPrice: null,
  },
  {
    sku: 'QUAK-OATS-1KG',
    sumundiProductId: 'SUM-10003',
    title: "Quaker Oats Old Fashioned",
    brand: "Quaker",
    slug: 'quaker-oats-old-fashioned-1kg',
    description: "100% whole grain rolled oats. High in fibre, naturally nutritious, and a wholesome start to any morning. 1kg resealable bag.",
    seoTitle: "Quaker Oats 1kg | KNB Marketplace Ghana",
    seoDescription: "Quaker Oats Old Fashioned 1kg. Order American groceries online in Ghana from KNB Marketplace.",
    basePrice: 42.00,
    stockQty: 67,
    categoryIds: ['food-groceries', 'deals'],
    isFeatured: true,
    imageUrl: '/airo-assets/images/products/quaker-oats',
    promoPrice: 36.00,
  },
  // ── Beverages ─────────────────────────────────────────────────────────────
  {
    sku: 'COKE-CAN-330ML',
    sumundiProductId: 'SUM-20001',
    title: "Coca-Cola Classic Can",
    brand: "Coca-Cola",
    slug: 'coca-cola-classic-can-330ml',
    description: "The original and iconic Coca-Cola. Crisp, refreshing, and unmistakably delicious. 330ml can. Sold individually.",
    seoTitle: "Coca-Cola Classic 330ml Can | KNB Marketplace Ghana",
    seoDescription: "Buy Coca-Cola Classic 330ml cans online in Ghana. Fast delivery from KNB Marketplace.",
    basePrice: 8.50,
    stockQty: 312,
    categoryIds: ['beverages'],
    isFeatured: true,
    imageUrl: '/airo-assets/images/products/coca-cola',
    promoPrice: null,
  },
  {
    sku: 'GATO-BLUE-750ML',
    sumundiProductId: 'SUM-20002',
    title: "Gatorade Cool Blue",
    brand: "Gatorade",
    slug: 'gatorade-cool-blue-750ml',
    description: "Replenish electrolytes and stay hydrated with Gatorade Cool Blue. Scientifically formulated for athletes and active lifestyles. 750ml bottle.",
    seoTitle: "Gatorade Cool Blue 750ml | KNB Marketplace Ghana",
    seoDescription: "Gatorade Cool Blue 750ml sports drink. Order American beverages online in Ghana.",
    basePrice: 22.00,
    stockQty: 4,
    categoryIds: ['beverages'],
    isFeatured: false,
    imageUrl: null,
    promoPrice: null,
  },
  // ── Personal Care ─────────────────────────────────────────────────────────
  {
    sku: 'DOVE-BWSH-400ML',
    sumundiProductId: 'SUM-30001',
    title: "Dove Deep Moisture Body Wash",
    brand: "Dove",
    slug: 'dove-deep-moisture-body-wash-400ml',
    description: "Dove Deep Moisture Body Wash with NutriumMoisture™ technology. Leaves skin soft, smooth, and nourished. 400ml pump bottle.",
    seoTitle: "Dove Deep Moisture Body Wash 400ml | KNB Marketplace Ghana",
    seoDescription: "Dove Deep Moisture Body Wash 400ml. Buy personal care products online in Ghana from KNB.",
    basePrice: 48.00,
    stockQty: 55,
    categoryIds: ['personal-care'],
    isFeatured: false,
    imageUrl: '/airo-assets/images/products/dove-body-wash',
    promoPrice: 40.00,
  },
  {
    sku: 'COLG-TPST-150G',
    sumundiProductId: 'SUM-30002',
    title: "Colgate Total Whitening Toothpaste",
    brand: "Colgate",
    slug: 'colgate-total-whitening-toothpaste-150g',
    description: "Colgate Total Whitening provides 12-hour antibacterial protection. Whitens teeth, freshens breath, and strengthens enamel. 150g tube.",
    seoTitle: "Colgate Total Whitening Toothpaste 150g | KNB Marketplace Ghana",
    seoDescription: "Colgate Total Whitening Toothpaste 150g. Order personal care products in Ghana from KNB Marketplace.",
    basePrice: 24.00,
    stockQty: 0,
    categoryIds: ['personal-care'],
    isFeatured: false,
    imageUrl: null,
    promoPrice: null,
  },
  // ── Household ─────────────────────────────────────────────────────────────
  {
    sku: 'TIDE-LQUD-1.5L',
    sumundiProductId: 'SUM-40001',
    title: "Tide Original Liquid Detergent",
    brand: "Tide",
    slug: 'tide-original-liquid-detergent-1-5l',
    description: "Tide Original Liquid Detergent delivers a powerful clean on the first wash. Removes tough stains and leaves clothes fresh. 1.5L bottle.",
    seoTitle: "Tide Original Liquid Detergent 1.5L | KNB Marketplace Ghana",
    seoDescription: "Tide Original Liquid Detergent 1.5L. Buy American household products online in Ghana.",
    basePrice: 65.00,
    stockQty: 38,
    categoryIds: ['household'],
    isFeatured: true,
    imageUrl: '/airo-assets/images/products/tide-detergent',
    promoPrice: null,
  },
  {
    sku: 'GLAD-BAGS-30CT',
    sumundiProductId: 'SUM-40002',
    title: "Glad ForceFlex Trash Bags",
    brand: "Glad",
    slug: 'glad-forceflex-trash-bags-30ct',
    description: "Glad ForceFlex trash bags stretch to resist rips and tears. Leak-proof bottom seal. 30 count, 30-gallon capacity.",
    seoTitle: "Glad ForceFlex Trash Bags 30ct | KNB Marketplace Ghana",
    seoDescription: "Glad ForceFlex Trash Bags 30ct. Order household essentials online in Ghana from KNB Marketplace.",
    basePrice: 38.00,
    stockQty: 72,
    categoryIds: ['household'],
    isFeatured: false,
    imageUrl: null,
    promoPrice: null,
  },
];

// ── Seed each product ─────────────────────────────────────────────────────────
let created = 0;
let skipped = 0;

for (const def of productDefs) {
  // Check if already exists
  const existing = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.sku, def.sku))
    .limit(1);

  if (existing[0]) {
    console.log(`  ⏭  Skipped (exists): ${def.title}`);
    skipped++;
    continue;
  }

  const productId = randomUUID();

  // Insert product
  await db.insert(products).values({
    id: productId,
    sku: def.sku,
    sumundiProductId: def.sumundiProductId,
    title: def.title,
    brand: def.brand,
    slug: def.slug,
    description: def.description,
    seoTitle: def.seoTitle,
    seoDescription: def.seoDescription,
    basePriceCache: def.basePrice.toFixed(2),
    status: 'ACTIVE',
    isVisible: true,
    isFeatured: def.isFeatured,
  });

  // Insert integration mapping
  await db.insert(integrationMappings).values({
    id: randomUUID(),
    provider: 'sumundi',
    knbEntityType: 'product',
    knbEntityId: productId,
    externalId: def.sumundiProductId,
    externalRef: def.sku,
  });

  // Insert primary image if available
  if (def.imageUrl) {
    await db.insert(productImages).values({
      id: randomUUID(),
      productId,
      imageUrl: def.imageUrl,
      altText: def.title,
      sortOrder: 0,
      isPrimary: true,
    });
  }

  // Insert category links
  for (const catSlug of def.categoryIds) {
    const catId = catMap.get(catSlug);
    if (catId) {
      await db.insert(productCategories).values({ productId, categoryId: catId });
    }
  }

  // Insert cached inventory
  await db.insert(cachedInventory).values({
    sku: def.sku,
    cachedQuantity: def.stockQty,
    lastSyncedAt: new Date(),
    syncStatus: 'OK',
  });

  // Insert promotional price if defined
  if (def.promoPrice !== null) {
    const now = new Date();
    const endDate = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000); // 7 days
    await db.insert(productPromotions).values({
      id: randomUUID(),
      productId,
      promotionalPrice: def.promoPrice.toFixed(2),
      startDate: now,
      endDate,
      isActive: true,
    });
  }

  const stockLabel = def.stockQty <= 0 ? '❌ OUT' : def.stockQty <= 5 ? '⚠️  LOW' : '✅ IN';
  const saleLabel = def.promoPrice ? ` 🏷  GH₵${def.promoPrice} (was GH₵${def.basePrice})` : ` GH₵${def.basePrice}`;
  console.log(`  ✓ ${def.title}${saleLabel} [${stockLabel}]`);
  created++;
}

console.log(`\n✅ Product seed complete.`);
console.log(`   Created: ${created}  |  Skipped: ${skipped}`);
console.log(`\n   Test endpoints:`);
console.log(`     GET  /api/categories`);
console.log(`     GET  /api/products`);
console.log(`     GET  /api/products?category=food-groceries`);
console.log(`     GET  /api/products?sort=price_asc`);
console.log(`     GET  /api/products/campbells-tomato-soup-400g`);

process.exit(0);
