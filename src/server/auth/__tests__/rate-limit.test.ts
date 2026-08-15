/**
 * KNB Marketplace — Rate Limiter Unit Tests
 */

/**
 * KNB Marketplace — Rate Limiter Unit Tests
 */

import { describe, it, expect } from 'vitest';
import { recordFailedAttempt, resetAttempts, isRateLimited } from '../rate-limit.js';

// Use unique IPs per test to avoid cross-test pollution
let testIpCounter = 0;
function freshIp(): string {
  return `192.168.1.${++testIpCounter}`;
}

describe('recordFailedAttempt', () => {
  it('does not rate-limit before threshold', () => {
    const ip = freshIp();
    for (let i = 0; i < 4; i++) {
      const limited = recordFailedAttempt(ip);
      expect(limited).toBe(false);
    }
  });

  it('rate-limits after 5 failed attempts', () => {
    const ip = freshIp();
    let limited = false;
    for (let i = 0; i < 6; i++) {
      limited = recordFailedAttempt(ip);
    }
    expect(limited).toBe(true);
  });

  it('rate-limits by email independently of IP', () => {
    const ip = freshIp();
    const email = `test-${Date.now()}@example.com`;
    let limited = false;
    for (let i = 0; i < 6; i++) {
      limited = recordFailedAttempt(ip, email);
    }
    expect(limited).toBe(true);
  });
});

describe('resetAttempts', () => {
  it('clears rate limit after reset', () => {
    const ip = freshIp();
    for (let i = 0; i < 6; i++) recordFailedAttempt(ip);
    expect(isRateLimited(ip)).toBe(true);
    resetAttempts(ip);
    expect(isRateLimited(ip)).toBe(false);
  });
});

describe('isRateLimited', () => {
  it('returns false for a fresh IP', () => {
    expect(isRateLimited(freshIp())).toBe(false);
  });

  it('returns true after threshold exceeded', () => {
    const ip = freshIp();
    for (let i = 0; i < 6; i++) recordFailedAttempt(ip);
    expect(isRateLimited(ip)).toBe(true);
  });
});
