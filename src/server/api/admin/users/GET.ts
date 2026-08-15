/**
 * GET /api/admin/users
 *
 * Paginated user list with optional role filter.
 * Roles: OWNER, CUSTOMER_SUPPORT
 *
 * Query params:
 *   page    (default 1)
 *   limit   (default 20, max 100)
 *   role    filter by role
 *   search  partial match on email or phone
 */

import type { Request, Response } from 'express';
import { z } from 'zod';
import { db } from '../../../db/client.js';
import { users } from '../../../db/schema.js';
import { and, desc, eq, like, or, sql } from 'drizzle-orm';

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  role: z.string().optional(),
  search: z.string().max(128).optional(),
});

export default async function handler(req: Request, res: Response): Promise<void> {
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid query parameters', details: parsed.error.flatten() });
    return;
  }

  const { page, limit, role, search } = parsed.data;
  const offset = (page - 1) * limit;

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const conditions: any[] = [];

    if (role) {
      conditions.push(eq(users.role, role as 'OWNER' | 'ORDER_MANAGER' | 'MARKETING_MANAGER' | 'CUSTOMER_SUPPORT' | 'INVENTORY_VIEWER' | 'CUSTOMER'));
    }

    if (search) {
      const pattern = `%${search}%`;
      conditions.push(or(like(users.email, pattern), like(users.phone, pattern)));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, countResult] = await Promise.all([
      db
        .select({
          id: users.id,
          email: users.email,
          phone: users.phone,
          role: users.role,
          isVerified: users.isVerified,
          mfaEnabled: users.mfaEnabled,
          isActive: users.isActive,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(where)
        .orderBy(desc(users.createdAt))
        .limit(limit)
        .offset(offset),

      db
        .select({ count: sql<number>`COUNT(*)` })
        .from(users)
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
    console.error('admin.users.list.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to fetch users' });
  }
}
