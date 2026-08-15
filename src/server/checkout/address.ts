/**
 * KNB Marketplace — Ghana Address Engine
 *
 * Validates delivery addresses with Ghana-specific rules:
 *   - GhanaPost GPS digital address format (e.g. GA-183-9021)
 *   - 16 administrative regions
 *   - Ghanaian phone number format (+233...)
 *   - Mandatory street/landmark description for GH addresses
 *
 * International addresses use a relaxed schema (postal code required
 * for countries where it is mandatory).
 */

import { z } from 'zod';

// ── Ghana administrative regions ─────────────────────────────────────────────

export const GHANA_REGIONS = [
  'Greater Accra',
  'Ashanti',
  'Western',
  'Eastern',
  'Central',
  'Volta',
  'Northern',
  'Upper East',
  'Upper West',
  'Brong-Ahafo',
  'Bono',
  'Bono East',
  'Ahafo',
  'Savannah',
  'North East',
  'Oti',
  'Western North',
] as const;

export type GhanaRegion = (typeof GHANA_REGIONS)[number];

// ── GhanaPost GPS format ──────────────────────────────────────────────────────
// Format: 2-letter region prefix + hyphen + 3-digit area code + hyphen + 4-digit code
// Examples: GA-183-9021, AK-039-5028, AS-001-1234
// The prefix is 2 uppercase letters; area code is 2–4 digits; last segment is 3–5 digits.
// We accept the common GhanaPost format: XX-DDD-DDDD (flexible digit counts).

export const DIGITAL_ADDRESS_REGEX = /^[A-Z]{2}-\d{2,4}-\d{3,5}$/;

/**
 * Validate a GhanaPost GPS digital address string.
 * Returns true if valid, false otherwise.
 */
export function isValidDigitalAddress(value: string): boolean {
  return DIGITAL_ADDRESS_REGEX.test(value.toUpperCase());
}

// ── Phone validation ──────────────────────────────────────────────────────────
// Accepts:
//   +233XXXXXXXXX  (international Ghanaian)
//   0XXXXXXXXX     (local Ghanaian, 10 digits)
//   +[1-9]...      (any international format)

export const GHANA_PHONE_REGEX = /^(\+233[0-9]{9}|0[0-9]{9}|\+[1-9][0-9]{7,14})$/;

export function isValidGhanaPhone(value: string): boolean {
  return GHANA_PHONE_REGEX.test(value.replace(/\s/g, ''));
}

// ── Address schemas ───────────────────────────────────────────────────────────

const phoneField = z
  .string()
  .min(1, 'Phone number is required')
  .refine((v) => isValidGhanaPhone(v.replace(/\s/g, '')), {
    message: 'Phone must be a valid Ghanaian number (+233...) or international format',
  });

/**
 * Ghana-specific address schema.
 * digital_address is optional (not all areas have GPS codes yet) but
 * validated when provided. street_landmark_description is mandatory.
 */
export const ghanaAddressSchema = z.object({
  recipientName: z.string().min(2, 'Recipient name is required').max(255),
  phonePrimary: phoneField,
  phoneSecondary: z.string().optional().nullable(),
  region: z.enum(GHANA_REGIONS as unknown as [string, ...string[]], {
    errorMap: () => ({ message: `Region must be one of the 16 administrative regions of Ghana` }),
  }),
  city: z.string().min(1, 'City is required').max(100),
  digitalAddress: z
    .string()
    .optional()
    .nullable()
    .refine(
      (v) => !v || isValidDigitalAddress(v),
      { message: 'Digital address must be in GhanaPost GPS format (e.g. GA-183-9021)' }
    ),
  streetLandmarkDescription: z
    .string()
    .min(5, 'Please provide a street address or landmark description (e.g. "Opposite Shell filling station, East Legon")')
    .max(1000),
  countryCode: z.literal('GH'),
  isDefault: z.boolean().optional().default(false),
});

/**
 * International address schema (non-GH).
 * Relaxed rules — postal code required, no digital address.
 */
export const internationalAddressSchema = z.object({
  recipientName: z.string().min(2).max(255),
  phonePrimary: z.string().min(7).max(32),
  phoneSecondary: z.string().optional().nullable(),
  region: z.string().min(1).max(100),
  city: z.string().min(1).max(100),
  postalCode: z.string().min(1, 'Postal code is required for international addresses').max(20),
  streetLandmarkDescription: z.string().min(5).max(1000),
  countryCode: z.string().length(2).toUpperCase(),
  isDefault: z.boolean().optional().default(false),
});

/**
 * Discriminated union — routes to GH or international schema based on countryCode.
 * Note: Zod discriminatedUnion requires literal values; we use a union instead
 * since the international branch accepts any non-GH 2-letter code.
 */
export const addressSchema = z.union([
  ghanaAddressSchema,
  internationalAddressSchema,
]);

export type GhanaAddressInput = z.infer<typeof ghanaAddressSchema>;
export type AddressInput = z.infer<typeof ghanaAddressSchema> | z.infer<typeof internationalAddressSchema>;

/**
 * Parse and validate an address payload.
 * Returns a discriminated result compatible with the ParseResult<T> pattern
 * used throughout the KNB auth layer.
 */
export function validateAddress(
  payload: unknown
): { ok: true; data: GhanaAddressInput } | { ok: false; error: string; fieldErrors: Record<string, string[]> } {
  // Determine which schema to use based on countryCode
  const raw = payload as Record<string, unknown>;
  const schema = raw?.countryCode === 'GH' ? ghanaAddressSchema : internationalAddressSchema;

  const result = schema.safeParse(payload);
  if (result.success) {
    return { ok: true, data: result.data as GhanaAddressInput };
  }

  const fieldErrors: Record<string, string[]> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.') || '_root';
    if (!fieldErrors[key]) fieldErrors[key] = [];
    fieldErrors[key].push(issue.message);
  }

  return {
    ok: false,
    error: 'Address validation failed',
    fieldErrors,
  };
}
