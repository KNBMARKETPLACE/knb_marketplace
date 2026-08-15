/**
 * KNB Marketplace — Auth Crypto Unit Tests
 */

import { describe, it, expect } from 'vitest';
import {
  hashPassword,
  verifyPassword,
  generateSessionToken,
  hashToken,
  generateAuthToken,
  generateTotpSecret,
  generateTotpCode,
  verifyTotpCode,
} from '../crypto.js';

describe('hashPassword / verifyPassword', () => {
  it('hashes a password and verifies it correctly', async () => {
    const hash = await hashPassword('TestPassword123!');
    expect(hash).not.toBe('TestPassword123!');
    expect(hash.startsWith('$2')).toBe(true); // bcrypt prefix
    const valid = await verifyPassword('TestPassword123!', hash);
    expect(valid).toBe(true);
  });

  it('rejects an incorrect password', async () => {
    const hash = await hashPassword('CorrectPassword1');
    const valid = await verifyPassword('WrongPassword1', hash);
    expect(valid).toBe(false);
  });

  it('produces different hashes for the same password (salt)', async () => {
    const hash1 = await hashPassword('SamePassword1');
    const hash2 = await hashPassword('SamePassword1');
    expect(hash1).not.toBe(hash2);
  });

  it('never stores plaintext', async () => {
    const plaintext = 'MyPlainPassword1';
    const hash = await hashPassword(plaintext);
    expect(hash).not.toContain(plaintext);
  });
});

describe('generateSessionToken', () => {
  it('returns a token and its SHA-256 hash', () => {
    const { token, hash } = generateSessionToken();
    expect(token).toHaveLength(128); // 64 bytes hex = 128 chars
    expect(hash).toHaveLength(64);   // SHA-256 hex = 64 chars
    expect(hash).toBe(hashToken(token));
  });

  it('generates unique tokens on each call', () => {
    const t1 = generateSessionToken();
    const t2 = generateSessionToken();
    expect(t1.token).not.toBe(t2.token);
    expect(t1.hash).not.toBe(t2.hash);
  });

  it('hash is deterministic for the same token', () => {
    const { token } = generateSessionToken();
    expect(hashToken(token)).toBe(hashToken(token));
  });
});

describe('generateAuthToken', () => {
  it('returns a token and hash of correct lengths', () => {
    const { token, hash } = generateAuthToken();
    expect(token).toHaveLength(64); // 32 bytes hex = 64 chars
    expect(hash).toHaveLength(64);
  });

  it('generates unique tokens', () => {
    const t1 = generateAuthToken();
    const t2 = generateAuthToken();
    expect(t1.token).not.toBe(t2.token);
  });
});

describe('TOTP MFA', () => {
  it('generates a valid TOTP secret', () => {
    const secret = generateTotpSecret();
    expect(secret.length).toBeGreaterThan(10);
  });

  it('verifies a correct TOTP code', async () => {
    const secret = generateTotpSecret();
    const validCode = await generateTotpCode(secret);
    expect(await verifyTotpCode(validCode, secret)).toBe(true);
  });

  it('rejects an incorrect TOTP code', async () => {
    const secret = generateTotpSecret();
    expect(await verifyTotpCode('000000', secret)).toBe(false);
  });

  it('rejects a malformed TOTP code without throwing', async () => {
    const secret = generateTotpSecret();
    expect(await verifyTotpCode('not-a-code', secret)).toBe(false);
  });
});
