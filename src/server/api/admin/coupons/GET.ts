/**
 * GET /api/admin/coupons
 *
 * List all coupons (active and expired) with usage stats.
 * Roles: OWNER, MARKETING_MANAGER
 *
 * Query params:
 *   page     (default 1)
 *   limit    (default 20, max 100)
 *   active   'true' | 'false' — filter by isActive flag
 */

import type { Request, Response } from 'express';
import { z } from 'zod';
import { db } from '../../../db/client.js';
import { coupons } from '../../../db/schema.js';
import { and, desc, eq, sql } from 'drizzle-orm';

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  active: z.enum(['true', 'false']).optional(),
});

export default async function handler(req: Request, res: Response): Promise<void> {
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid query parameters', details: parsed.error.flatten() });
    return;
  }

  const { page, limit, active } = parsed.data;
  const offset = (page - 1) * limit;

  try {
    const conditions = [];
    if (active !== undefined) {
      conditions.push(eq(coupons.isActive, active === 'true'));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, countResult] = await Promise.all([
      db
        .select()
        .from(coupons)
        .where(where)
        .orderBy(desc(coupons.createdAt))
        .limit(limit)
        .offset(offset),

      db
        .select({ count: sql<number>`COUNT(*)` })
        .from(coupons)
        .where(where),
    ]);

    res.json({
      data: rows,
      pagination: {
        page,
        limit,
        total: Number(countResult[0]?.count ?? 0),
        totalPages: Math.ceil(Number(countResult[0]?.count ?? 0) / limit),
      },
    });
  } catch (err) {
    console.error('admin.coupons.list.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to fetch coupons' });
  }
}
