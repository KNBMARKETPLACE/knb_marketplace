/**
 * KNB Marketplace — Auth Validation Unit Tests
 */

import { describe, it, expect } from 'vitest';
import { registerSchema, loginSchema, resetPasswordSchema, parseBody } from '../validation.js';

describe('registerSchema', () => {
  const valid = { email: 'user@example.com', password: 'Password123', phone: '+233551234567' };

  it('accepts valid registration data', () => {
    const result = registerSchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  it('rejects invalid email', () => {
    const result = registerSchema.safeParse({ ...valid, email: 'not-an-email' });
    expect(result.success).toBe(false);
  });

  it('rejects password shorter than 8 characters', () => {
    const result = registerSchema.safeParse({ ...valid, password: 'Ab1' });
    expect(result.success).toBe(false);
  });

  it('rejects password without uppercase', () => {
    const result = registerSchema.safeParse({ ...valid, password: 'password123' });
    expect(result.success).toBe(false);
  });

  it('rejects password without number', () => {
    const result = registerSchema.safeParse({ ...valid, password: 'PasswordOnly' });
    expect(result.success).toBe(false);
  });

  it('normalises email to lowercase', () => {
    const result = registerSchema.safeParse({ ...valid, email: 'USER@EXAMPLE.COM' });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.email).toBe('user@example.com');
  });

  it('accepts registration without optional phone', () => {
    const { phone: _p, ...noPhone } = valid;
    const result = registerSchema.safeParse(noPhone);
    expect(result.success).toBe(true);
  });
});

describe('loginSchema', () => {
  it('accepts valid credentials', () => {
    const result = loginSchema.safeParse({ email: 'user@example.com', password: 'anypassword' });
    expect(result.success).toBe(true);
  });

  it('rejects empty password', () => {
    const result = loginSchema.safeParse({ email: 'user@example.com', password: '' });
    expect(result.success).toBe(false);
  });
});

describe('resetPasswordSchema', () => {
  it('accepts valid reset data', () => {
    const result = resetPasswordSchema.safeParse({ token: 'abc123', password: 'NewPassword1' });
    expect(result.success).toBe(true);
  });

  it('rejects weak new password', () => {
    const result = resetPasswordSchema.safeParse({ token: 'abc123', password: 'weak' });
    expect(result.success).toBe(false);
  });
});

describe('parseBody', () => {
  it('returns data on success', () => {
    const result = parseBody(loginSchema, { email: 'a@b.com', password: 'pass' });
    expect(result.ok).toBe(true);
    expect(result.data).toBeDefined();
    expect(result.error).toBeUndefined();
  });

  it('returns error and fieldErrors on failure', () => {
    const result = parseBody(loginSchema, { email: 'bad', password: '' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBeDefined();
      expect(result.fieldErrors).toBeDefined();
    }
    expect(result.data).toBeUndefined();
  });
});
