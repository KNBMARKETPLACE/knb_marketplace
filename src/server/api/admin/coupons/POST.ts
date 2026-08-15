/**
 * POST /api/admin/coupons
 *
 * Create a new discount coupon.
 * Roles: OWNER, MARKETING_MANAGER
 *
 * Body:
 *   code           string (unique, uppercase enforced)
 *   type           'PERCENT' | 'FIXED'
 *   value          number (percentage 0–100 for PERCENT; GHS amount for FIXED)
 *   minOrderAmount number (optional, GHS)
 *   maxUses        number (optional; null = unlimited)
 *   validFrom      ISO datetime string
 *   validUntil     ISO datetime string
 */

import type { Request, Response } from 'express';
import { z } from 'zod';
import { randomUUID } from 'crypto';
import { db } from '../../../db/client.js';
import { coupons } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { writeAuditLog, auditContext } from '../../../admin/audit.js';

const bodySchema = z
  .object({
    code: z
      .string()
      .min(3)
      .max(64)
      .regex(/^[A-Z0-9_-]+$/, 'Code must be uppercase alphanumeric with hyphens/underscores'),
    type: z.enum(['PERCENT', 'FIXED']),
    value: z.number().positive(),
    minOrderAmount: z.number().nonnegative().optional(),
    maxUses: z.number().int().positive().optional().nullable(),
    validFrom: z.string().datetime(),
    validUntil: z.string().datetime(),
  })
  .refine(
    (d) => new Date(d.validUntil) > new Date(d.validFrom),
    { message: 'validUntil must be after validFrom', path: ['validUntil'] }
  )
  .refine(
    (d) => d.type !== 'PERCENT' || d.value <= 100,
    { message: 'PERCENT discount cannot exceed 100', path: ['value'] }
  );

export default async function handler(req: Request, res: Response): Promise<void> {
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
    return;
  }

  const { code, type, value, minOrderAmount, maxUses, validFrom, validUntil } = parsed.data;
  const { actorId, ipAddress } = auditContext(req);

  try {
    // Check uniqueness
    const [existing] = await db
      .select({ id: coupons.id })
      .from(coupons)
      .where(eq(coupons.code, code))
      .limit(1);

    if (existing) {
      res.status(409).json({ error: 'Coupon code already exists' });
      return;
    }

    await db.insert(coupons).values({
      id: randomUUID(),
      code,
      type: type as 'PERCENT' | 'FIXED',
      value: value.toFixed(2),
      minOrderAmount: minOrderAmount != null ? minOrderAmount.toFixed(2) : null,
      maxUses: maxUses ?? null,
      validFrom: new Date(validFrom),
      validUntil: new Date(validUntil),
      isActive: true,
    });

    // Fetch the created coupon for the response
    const [created] = await db
      .select()
      .from(coupons)
      .where(eq(coupons.code, code))
      .limit(1);

    await writeAuditLog({
      actorId,
      action: 'COUPON_CREATE',
      resource: 'coupons',
      resourceId: created?.id ?? null,
      ipAddress,
      diff: { after: { code, type, value, maxUses, validFrom, validUntil } },
    });

    res.status(201).json({ ok: true, coupon: created });
  } catch (err) {
    console.error('admin.coupons.create.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to create coupon' });
  }
}
