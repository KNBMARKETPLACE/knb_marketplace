/**
 * KNB Marketplace — Base Seed Data
 *
 * Seeds the minimum configuration required to run the application:
 *   - Base currency: GHS (Ghana Cedi)
 *   - Default country: GH (Ghana)
 *   - Initial delivery zones: Greater Accra, Ashanti
 *   - Initial product categories
 *
 * Run with: npx tsx src/server/db/seed.ts
 *
 * Safe to re-run — uses INSERT IGNORE / upsert patterns.
 * Does NOT seed real customer data, orders, or payment records.
 */

import { db } from './client.js';
import {
  configCurrencies,
  configCountries,
  deliveryZones,
  categories,
} from './schema.js';
import { sql } from 'drizzle-orm';
import { randomUUID } from 'crypto';

async function seed() {
  console.log('🌱 KNB Marketplace — seeding base data...\n');

  // ── 1. Currencies ────────────────────────────────────────────────────────
  console.log('  → Seeding currencies...');
  await db
    .insert(configCurrencies)
    .values([
      {
        code: 'GHS',
        symbol: 'GH₵',
        exchangeRateToBase: '1.0000',
        isDefault: true,
        isActive: true,
      },
      // USD included for future international expansion — not active by default
      {
        code: 'USD',
        symbol: '$',
        exchangeRateToBase: '0.0625', // approximate — update before activating
        isDefault: false,
        isActive: false,
      },
    ])
    .onDuplicateKeyUpdate({
      set: {
        symbol: sql`VALUES(symbol)`,
        isDefault: sql`VALUES(is_default)`,
        isActive: sql`VALUES(is_active)`,
      },
    });
  console.log('     ✓ GHS (default), USD (inactive)\n');

  // ── 2. Countries ─────────────────────────────────────────────────────────
  console.log('  → Seeding countries...');
  await db
    .insert(configCountries)
    .values([
      {
        isoCode: 'GH',
        name: 'Ghana',
        phoneCallingCode: '+233',
        isActive: true,
        addressFormatSchema: {
          fields: [
            { name: 'recipient_name', label: 'Full Name', required: true },
            { name: 'phone_primary', label: 'Primary Phone', required: true },
            { name: 'phone_secondary', label: 'Secondary Phone', required: false },
            { name: 'region', label: 'Region', required: true },
            { name: 'city', label: 'City / Town', required: true },
            {
              name: 'digital_address',
              label: 'GhanaPost GPS Address',
              required: false,
              hint: 'e.g. GA-123-4567',
            },
            {
              name: 'street_landmark_description',
              label: 'Street / Landmark Description',
              required: true,
              hint: 'Nearest landmark, street name, or directions',
            },
          ],
        },
      },
    ])
    .onDuplicateKeyUpdate({
      set: {
        name: sql`VALUES(name)`,
        isActive: sql`VALUES(is_active)`,
      },
    });
  console.log('     ✓ GH — Ghana\n');

  // ── 3. Delivery Zones ────────────────────────────────────────────────────
  console.log('  → Seeding delivery zones...');

  // Check if zones already exist to avoid duplicates on re-run
  const existingZones = await db.select().from(deliveryZones);
  const existingNames = new Set(existingZones.map((z) => z.zoneName));

  const zonesToInsert = [
    {
      id: randomUUID(),
      countryCode: 'GH',
      zoneName: 'Greater Accra',
      baseFee: '15.00',
      estimatedDeliveryTime: '1–2 business days',
      isActive: true,
    },
    {
      id: randomUUID(),
      countryCode: 'GH',
      zoneName: 'Ashanti',
      baseFee: '25.00',
      estimatedDeliveryTime: '2–3 business days',
      isActive: true,
    },
    {
      id: randomUUID(),
      countryCode: 'GH',
      zoneName: 'Eastern Region',
      baseFee: '30.00',
      estimatedDeliveryTime: '2–4 business days',
      isActive: true,
    },
    {
      id: randomUUID(),
      countryCode: 'GH',
      zoneName: 'Western Region',
      baseFee: '35.00',
      estimatedDeliveryTime: '3–5 business days',
      isActive: true,
    },
    {
      id: randomUUID(),
      countryCode: 'GH',
      zoneName: 'Central Region',
      baseFee: '30.00',
      estimatedDeliveryTime: '2–4 business days',
      isActive: true,
    },
    {
      id: randomUUID(),
      countryCode: 'GH',
      zoneName: 'Volta Region',
      baseFee: '35.00',
      estimatedDeliveryTime: '3–5 business days',
      isActive: true,
    },
    {
      id: randomUUID(),
      countryCode: 'GH',
      zoneName: 'Northern Region',
      baseFee: '45.00',
      estimatedDeliveryTime: '4–6 business days',
      isActive: true,
    },
    {
      id: randomUUID(),
      countryCode: 'GH',
      zoneName: 'Upper East Region',
      baseFee: '50.00',
      estimatedDeliveryTime: '5–7 business days',
      isActive: true,
    },
    {
      id: randomUUID(),
      countryCode: 'GH',
      zoneName: 'Upper West Region',
      baseFee: '50.00',
      estimatedDeliveryTime: '5–7 business days',
      isActive: true,
    },
  ].filter((z) => !existingNames.has(z.zoneName));

  if (zonesToInsert.length > 0) {
    await db.insert(deliveryZones).values(zonesToInsert);
    console.log(`     ✓ ${zonesToInsert.length} delivery zone(s) inserted`);
  } else {
    console.log('     ✓ Delivery zones already seeded — skipped');
  }
  console.log();

  // ── 4. Product Categories ────────────────────────────────────────────────
  console.log('  → Seeding product categories...');

  const existingCategories = await db.select().from(categories);
  const existingSlugs = new Set(existingCategories.map((c) => c.slug));

  const categoriesToInsert = [
    {
      id: randomUUID(),
      slug: 'food-groceries',
      name: 'Food & Groceries',
      parentId: null,
      sortOrder: 1,
      isActive: true,
    },
    {
      id: randomUUID(),
      slug: 'beverages',
      name: 'Beverages',
      parentId: null,
      sortOrder: 2,
      isActive: true,
    },
    {
      id: randomUUID(),
      slug: 'personal-care',
      name: 'Personal Care',
      parentId: null,
      sortOrder: 3,
      isActive: true,
    },
    {
      id: randomUUID(),
      slug: 'household',
      name: 'Household',
      parentId: null,
      sortOrder: 4,
      isActive: true,
    },
    {
      id: randomUUID(),
      slug: 'deals',
      name: 'Deals',
      parentId: null,
      sortOrder: 5,
      isActive: true,
    },
    {
      id: randomUUID(),
      slug: 'new-arrivals',
      name: 'New Arrivals',
      parentId: null,
      sortOrder: 6,
      isActive: true,
    },
  ].filter((c) => !existingSlugs.has(c.slug));

  if (categoriesToInsert.length > 0) {
    await db.insert(categories).values(categoriesToInsert);
    console.log(`     ✓ ${categoriesToInsert.length} categor(ies) inserted`);
  } else {
    console.log('     ✓ Categories already seeded — skipped');
  }
  console.log();

  // ── 5. Seed sample products (development/staging only) ───────────────────
  console.log('  → Seeding sample products (dev/staging only)...');
  console.log('     ℹ  Sample products are inserted via a separate admin flow.');
  console.log('        In production, products are synced from Sumundi.');
  console.log('        Skipping product seed — no fake inventory data created.\n');

  console.log('✅ Base seed complete.\n');
  console.log('   Tables seeded:');
  console.log('     config_currencies  → GHS (default), USD (inactive)');
  console.log('     config_countries   → GH (Ghana)');
  console.log('     delivery_zones     → 9 Ghana regions');
  console.log('     categories         → 6 product categories\n');
  console.log('   Next steps:');
  console.log('     1. Provide Sumundi API documentation to enable product sync');
  console.log('     2. Create the first OWNER admin account via the setup script');
  console.log('     3. Configure payment provider credentials when selected\n');

  process.exit(0);
}

seed().catch((err) => {
  console.error('❌ Seed failed:', err);
  process.exit(1);
});
