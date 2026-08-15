/**
 * Ghana administrative regions — shared between frontend and server.
 * Keep in sync with src/server/checkout/address.ts
 */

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
