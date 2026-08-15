/**
 * KNB Marketplace — Auth Dev Seed Script
 *
 * Creates development test accounts:
 *   - OWNER admin (MFA not yet configured — must be set up via /api/auth/mfa/setup)
 *   - CUSTOMER test account
 *
 * ⚠️  DEVELOPMENT / STAGING ONLY — never run in production.
 * ⚠️  Credentials below are for local development only.
 *
 * Run with: npx tsx src/server/db/seed-auth.ts
 * Safe to re-run — skips existing accounts.
 */

import { db } from './client.js';
import { users } from './schema.js';
import { eq } from 'drizzle-orm';
import { hashPassword } from '../auth/crypto.js';
import { randomUUID } from 'crypto';

const DEV_ACCOUNTS = [
  {
    email: 'owner@knbmarketplace.dev',
    password: 'KNBOwner2026!',
    role: 'OWNER' as const,
    label: 'OWNER admin',
  },
  {
    email: 'manager@knbmarketplace.dev',
    password: 'KNBManager2026!',
    role: 'ORDER_MANAGER' as const,
    label: 'ORDER_MANAGER',
  },
  {
    email: 'customer@knbmarketplace.dev',
    password: 'KNBCustomer2026!',
    role: 'CUSTOMER' as const,
    label: 'CUSTOMER test account',
  },
];

async function seedAuth() {
  console.log('🔐 KNB Marketplace — seeding dev auth accounts...\n');
  console.log('⚠️  DEV/STAGING ONLY — never run in production\n');

  for (const account of DEV_ACCOUNTS) {
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, account.email))
      .limit(1);

    if (existing.length > 0) {
      console.log(`  ✓ ${account.label} (${account.email}) — already exists, skipped`);
      continue;
    }

    const passwordHash = await hashPassword(account.password);
    const userId = randomUUID();

    await db.insert(users).values({
      id: userId,
      email: account.email,
      passwordHash,
      role: account.role,
      isVerified: true, // dev accounts pre-verified
      mfaEnabled: false,
      isActive: true,
    });

    console.log(`  ✓ Created ${account.label}`);
    console.log(`     Email:    ${account.email}`);
    console.log(`     Password: ${account.password}`);
    console.log(`     Role:     ${account.role}`);
    if (account.role === 'OWNER') {
      console.log(`     ⚠️  MFA not configured — set up via POST /api/auth/mfa/setup after login`);
    }
    console.log();
  }

  console.log('✅ Auth seed complete.\n');
  console.log('   API endpoints:');
  console.log('     POST /api/auth/register');
  console.log('     POST /api/auth/login');
  console.log('     POST /api/auth/logout');
  console.log('     GET  /api/auth/me');
  console.log('     POST /api/auth/forgot-password');
  console.log('     POST /api/auth/reset-password');
  console.log('     POST /api/auth/mfa/verify');
  console.log('     POST /api/auth/mfa/setup');
  console.log('     POST /api/auth/mfa/setup/confirm\n');

  process.exit(0);
}

seedAuth().catch((err) => {
  console.error('❌ Auth seed failed:', err);
  process.exit(1);
});
