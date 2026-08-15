/**
 * KNB Marketplace — Ghana Address Engine Tests
 *
 * Covers:
 *   - GhanaPost GPS digital address format validation
 *   - Ghana region enum validation (all 16 regions)
 *   - Phone number format validation (local + international)
 *   - Mandatory street/landmark description
 *   - is_default handling
 *   - validateAddress discriminated union routing
 */

import { describe, it, expect } from 'vitest';
import {
  isValidDigitalAddress,
  isValidGhanaPhone,
  validateAddress,
  GHANA_REGIONS,
  ghanaAddressSchema,
} from '../address.js';

// ── isValidDigitalAddress ─────────────────────────────────────────────────────

describe('isValidDigitalAddress', () => {
  it('accepts standard GhanaPost GPS format', () => {
    expect(isValidDigitalAddress('GA-183-9021')).toBe(true);
    expect(isValidDigitalAddress('AK-039-5028')).toBe(true);
    expect(isValidDigitalAddress('AS-001-1234')).toBe(true);
    expect(isValidDigitalAddress('WN-123-45678')).toBe(true);
  });

  it('is case-insensitive', () => {
    expect(isValidDigitalAddress('ga-183-9021')).toBe(true);
    expect(isValidDigitalAddress('Ga-183-9021')).toBe(true);
  });

  it('rejects missing hyphens', () => {
    expect(isValidDigitalAddress('GA1839021')).toBe(false);
    expect(isValidDigitalAddress('GA183-9021')).toBe(false);
  });

  it('rejects wrong prefix length', () => {
    expect(isValidDigitalAddress('GAA-183-9021')).toBe(false);
    expect(isValidDigitalAddress('G-183-9021')).toBe(false);
  });

  it('rejects numeric prefix', () => {
    expect(isValidDigitalAddress('12-183-9021')).toBe(false);
  });

  it('rejects empty string', () => {
    expect(isValidDigitalAddress('')).toBe(false);
  });

  it('rejects too-short last segment', () => {
    expect(isValidDigitalAddress('GA-183-90')).toBe(false);
  });
});

// ── isValidGhanaPhone ─────────────────────────────────────────────────────────

describe('isValidGhanaPhone', () => {
  it('accepts +233 international format', () => {
    expect(isValidGhanaPhone('+233553630737')).toBe(true);
    expect(isValidGhanaPhone('+233303981258')).toBe(true);
  });

  it('accepts local 0XX format (10 digits)', () => {
    expect(isValidGhanaPhone('0553630737')).toBe(true);
    expect(isValidGhanaPhone('0303981258')).toBe(true);
  });

  it('accepts other international formats', () => {
    expect(isValidGhanaPhone('+447911123456')).toBe(true);
    expect(isValidGhanaPhone('+12025551234')).toBe(true);
  });

  it('rejects too-short numbers', () => {
    expect(isValidGhanaPhone('0553')).toBe(false);
    expect(isValidGhanaPhone('+233553')).toBe(false);
  });

  it('rejects numbers without country code or leading 0', () => {
    expect(isValidGhanaPhone('553630737')).toBe(false);
  });

  it('ignores spaces when validating', () => {
    expect(isValidGhanaPhone('+233 55 363 0737')).toBe(true);
  });
});

// ── GHANA_REGIONS ─────────────────────────────────────────────────────────────

describe('GHANA_REGIONS', () => {
  it('contains exactly 17 entries (16 regions + Brong-Ahafo legacy)', () => {
    expect(GHANA_REGIONS.length).toBe(17);
  });

  it('includes all major regions', () => {
    expect(GHANA_REGIONS).toContain('Greater Accra');
    expect(GHANA_REGIONS).toContain('Ashanti');
    expect(GHANA_REGIONS).toContain('Western');
    expect(GHANA_REGIONS).toContain('Northern');
    expect(GHANA_REGIONS).toContain('Volta');
  });

  it('includes the 6 new regions created in 2019', () => {
    expect(GHANA_REGIONS).toContain('Bono');
    expect(GHANA_REGIONS).toContain('Bono East');
    expect(GHANA_REGIONS).toContain('Ahafo');
    expect(GHANA_REGIONS).toContain('Savannah');
    expect(GHANA_REGIONS).toContain('North East');
    expect(GHANA_REGIONS).toContain('Oti');
    expect(GHANA_REGIONS).toContain('Western North');
  });
});

// ── ghanaAddressSchema ────────────────────────────────────────────────────────

describe('ghanaAddressSchema', () => {
  const validAddress = {
    recipientName: 'Kwame Mensah',
    phonePrimary: '+233553630737',
    region: 'Greater Accra',
    city: 'Accra',
    digitalAddress: 'GA-183-9021',
    streetLandmarkDescription: 'Opposite Shell filling station, East Legon',
    countryCode: 'GH' as const,
    isDefault: false,
  };

  it('accepts a fully valid Ghana address', () => {
    const result = ghanaAddressSchema.safeParse(validAddress);
    expect(result.success).toBe(true);
  });

  it('accepts address without digital address (optional)', () => {
    const { digitalAddress: _da, ...withoutDigital } = validAddress;
    const result = ghanaAddressSchema.safeParse(withoutDigital);
    expect(result.success).toBe(true);
  });

  it('rejects invalid digital address format', () => {
    const result = ghanaAddressSchema.safeParse({ ...validAddress, digitalAddress: 'INVALID' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const err = result.error.issues.find((i) => i.path.includes('digitalAddress'));
      expect(err).toBeDefined();
    }
  });

  it('rejects invalid region', () => {
    const result = ghanaAddressSchema.safeParse({ ...validAddress, region: 'Fake Region' });
    expect(result.success).toBe(false);
  });

  it('rejects invalid phone number', () => {
    const result = ghanaAddressSchema.safeParse({ ...validAddress, phonePrimary: '123' });
    expect(result.success).toBe(false);
  });

  it('rejects missing street/landmark description', () => {
    const result = ghanaAddressSchema.safeParse({ ...validAddress, streetLandmarkDescription: '' });
    expect(result.success).toBe(false);
  });

  it('rejects too-short street description (< 5 chars)', () => {
    const result = ghanaAddressSchema.safeParse({ ...validAddress, streetLandmarkDescription: 'Hi' });
    expect(result.success).toBe(false);
  });

  it('rejects missing recipient name', () => {
    const result = ghanaAddressSchema.safeParse({ ...validAddress, recipientName: '' });
    expect(result.success).toBe(false);
  });

  it('defaults isDefault to false when omitted', () => {
    const { isDefault: _id, ...withoutDefault } = validAddress;
    const result = ghanaAddressSchema.safeParse(withoutDefault);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.isDefault).toBe(false);
    }
  });
});

// ── validateAddress ───────────────────────────────────────────────────────────

describe('validateAddress', () => {
  it('returns ok: true for a valid GH address', () => {
    const result = validateAddress({
      recipientName: 'Ama Owusu',
      phonePrimary: '0303981258',
      region: 'Ashanti',
      city: 'Kumasi',
      streetLandmarkDescription: 'Near Kejetia Market, Adum',
      countryCode: 'GH',
    });
    expect(result.ok).toBe(true);
  });

  it('returns ok: false with fieldErrors for invalid GH address', () => {
    const result = validateAddress({
      recipientName: 'X',
      phonePrimary: '123',
      region: 'Fake',
      city: '',
      streetLandmarkDescription: 'Hi',
      countryCode: 'GH',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.fieldErrors).length).toBeGreaterThan(0);
    }
  });

  it('routes non-GH payload to international schema', () => {
    const result = validateAddress({
      recipientName: 'John Smith',
      phonePrimary: '+447911123456',
      region: 'England',
      city: 'London',
      postalCode: 'SW1A 1AA',
      streetLandmarkDescription: '10 Downing Street, Westminster',
      countryCode: 'GB',
    });
    expect(result.ok).toBe(true);
  });

  it('rejects international address missing postal code', () => {
    const result = validateAddress({
      recipientName: 'John Smith',
      phonePrimary: '+447911123456',
      region: 'England',
      city: 'London',
      streetLandmarkDescription: '10 Downing Street, Westminster',
      countryCode: 'GB',
    });
    expect(result.ok).toBe(false);
  });
});
