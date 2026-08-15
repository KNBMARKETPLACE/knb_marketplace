/**
 * KNB Marketplace — Auth Input Validation Schemas (Zod)
 *
 * All user-supplied auth inputs are validated here before any database
 * or crypto operation. Validation errors return 400 with field-level
 * messages — never expose internal error details to the client.
 */

import { z } from 'zod';

// ── Password rules ────────────────────────────────────────────────────────────
// OWASP ASVS 5.0 §2.1: minimum 12 chars, no maximum below 64, no complexity
// requirements beyond length — but we add a practical strength check.

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .refine(
    (p) => /[A-Z]/.test(p) && /[a-z]/.test(p) && /[0-9]/.test(p),
    'Password must contain at least one uppercase letter, one lowercase letter, and one number'
  );

// ── Phone: international or Ghana local format ────────────────────────────────
// Accepts: +233XXXXXXXXX, 0XXXXXXXXX, or international +XX...
const phoneSchema = z
  .string()
  .regex(
    /^\+?[0-9\s\-().]{7,20}$/,
    'Enter a valid phone number (e.g. +233 55 363 0737 or 0553630737)'
  )
  .optional();

// ── Register ──────────────────────────────────────────────────────────────────
export const registerSchema = z.object({
  email: z.string().email('Enter a valid email address').toLowerCase().trim(),
  password: passwordSchema,
  phone: phoneSchema,
  firstName: z.string().min(1, 'First name is required').max(100).trim().optional(),
  lastName: z.string().min(1, 'Last name is required').max(100).trim().optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;

// ── Login ─────────────────────────────────────────────────────────────────────
export const loginSchema = z.object({
  email: z.string().email('Enter a valid email address').toLowerCase().trim(),
  password: z.string().min(1, 'Password is required'),
});

export type LoginInput = z.infer<typeof loginSchema>;

// ── MFA verify ────────────────────────────────────────────────────────────────
export const mfaVerifySchema = z.object({
  /** Temporary challenge token returned by login for MFA-enabled accounts */
  challengeToken: z.string().min(1, 'Challenge token is required'),
  /** 6-digit TOTP code from authenticator app */
  totpCode: z
    .string()
    .length(6, 'TOTP code must be exactly 6 digits')
    .regex(/^\d{6}$/, 'TOTP code must be 6 digits'),
});

export type MfaVerifyInput = z.infer<typeof mfaVerifySchema>;

// ── Forgot password ───────────────────────────────────────────────────────────
export const forgotPasswordSchema = z.object({
  email: z.string().email('Enter a valid email address').toLowerCase().trim(),
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

// ── Reset password ────────────────────────────────────────────────────────────
export const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  password: passwordSchema,
});

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

// ── MFA setup ─────────────────────────────────────────────────────────────────
export const mfaSetupConfirmSchema = z.object({
  totpCode: z
    .string()
    .length(6, 'TOTP code must be exactly 6 digits')
    .regex(/^\d{6}$/, 'TOTP code must be 6 digits'),
});

export type MfaSetupConfirmInput = z.infer<typeof mfaSetupConfirmSchema>;

// ── Helpers ───────────────────────────────────────────────────────────────────

// ── parseBody return types ────────────────────────────────────────────────────
// Two distinct shapes so TypeScript narrows `data` to `T` (never undefined)
// after the `if (parsed.error)` guard in route handlers.

export type ParseSuccess<T> = { ok: true; data: T; error?: never; fieldErrors?: never };
export type ParseFailure = { ok: false; data?: never; error: string; fieldErrors?: Record<string, string> };
export type ParseResult<T> = ParseSuccess<T> | ParseFailure;

/**
 * Parse and validate a Zod schema against request body.
 * Returns { ok: true, data } on success or { ok: false, error, fieldErrors } on failure.
 * After `if (!parsed.ok)` TypeScript narrows `parsed.data` to `T`.
 */
export function parseBody<T>(schema: z.ZodSchema<T>, body: unknown): ParseResult<T> {
  const result = schema.safeParse(body);
  if (result.success) {
    return { ok: true, data: result.data };
  }
  const fieldErrors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const field = issue.path.join('.');
    if (field) fieldErrors[field] = issue.message;
  }
  return { ok: false, error: 'Validation failed', fieldErrors };
}
