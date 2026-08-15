/**
 * KNB Marketplace — Delivery Zone Resolution Engine
 *
 * Resolves the correct delivery zone (and fee) for a given customer region/city.
 *
 * Zone matching strategy:
 *   1. Exact zone name match (case-insensitive)
 *   2. Zone name contains the region string
 *   3. Fallback to the first active zone for the country (typically "Standard Delivery")
 *
 * All fees are in GHS.
 */

import { db } from '../db/client.js';
import { deliveryZones } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';

export interface DeliveryZoneResult {
  id: string;
  zoneName: string;
  baseFee: string;
  estimatedDeliveryTime: string | null;
}

/**
 * Resolve the best-matching delivery zone for a given country + region.
 * Returns null if no active zones exist for the country.
 */
export async function resolveDeliveryZone(
  countryCode: string,
  region: string
): Promise<DeliveryZoneResult | null> {
  const zones = await db
    .select({
      id: deliveryZones.id,
      zoneName: deliveryZones.zoneName,
      baseFee: deliveryZones.baseFee,
      estimatedDeliveryTime: deliveryZones.estimatedDeliveryTime,
    })
    .from(deliveryZones)
    .where(and(eq(deliveryZones.countryCode, countryCode), eq(deliveryZones.isActive, true)));

  if (zones.length === 0) return null;

  const regionLower = region.toLowerCase();

  // 1. Exact match
  const exact = zones.find((z) => z.zoneName.toLowerCase() === regionLower);
  if (exact) return exact;

  // 2. Zone name contains region
  const partial = zones.find((z) => z.zoneName.toLowerCase().includes(regionLower));
  if (partial) return partial;

  // 3. Region contains zone name
  const reverse = zones.find((z) => regionLower.includes(z.zoneName.toLowerCase()));
  if (reverse) return reverse;

  // 4. Fallback: first zone (typically "Standard Delivery")
  return zones[0] ?? null;
}

/**
 * Fetch all active delivery zones for a country — used by the storefront
 * to display shipping options before checkout.
 */
export async function getActiveZones(countryCode: string): Promise<DeliveryZoneResult[]> {
  return db
    .select({
      id: deliveryZones.id,
      zoneName: deliveryZones.zoneName,
      baseFee: deliveryZones.baseFee,
      estimatedDeliveryTime: deliveryZones.estimatedDeliveryTime,
    })
    .from(deliveryZones)
    .where(and(eq(deliveryZones.countryCode, countryCode), eq(deliveryZones.isActive, true)));
}
