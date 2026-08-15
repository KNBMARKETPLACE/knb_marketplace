/**
 * GET /api/admin/audit-logs
 * (handler file lives at api/admin/auditlog/GET.ts — registered with the hyphenated path)
 *
 * Paginated, filterable audit log stream.
 * Roles: OWNER only (audit logs contain sensitive operational data)
 *
 * Query params:
 *   page        (default 1)
 *   limit       (default 50, max 200)
 *   actorId     filter by actor UUID
 *   action      filter by action string (exact match)
 *   resource    filter by resource type (e.g. 'orders', 'users')
 *   resourceId  filter by specific resource ID
 *   dateFrom    ISO date string
 *   dateTo      ISO date string
 */

import type { Request, Response } from 'express';
import { z } from 'zod';
import { db } from '../../../db/client.js';
import { auditLogs } from '../../../db/schema.js';
import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  actorId: z.string().uuid().optional(),
  action: z.string().max(64).optional(),
  resource: z.string().max(64).optional(),
  resourceId: z.string().max(64).optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
});

export default async function handler(req: Request, res: Response): Promise<void> {
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid query parameters', details: parsed.error.flatten() });
    return;
  }

  const { page, limit, actorId, action, resource, resourceId, dateFrom, dateTo } = parsed.data;
  const offset = (page - 1) * limit;

  try {
    const conditions = [];

    if (actorId) conditions.push(eq(auditLogs.actorId, actorId));
    if (action) conditions.push(eq(auditLogs.action, action));
    if (resource) conditions.push(eq(auditLogs.resource, resource));
    if (resourceId) conditions.push(eq(auditLogs.resourceId, resourceId));
    if (dateFrom) conditions.push(gte(auditLogs.createdAt, new Date(dateFrom)));
    if (dateTo) {
      const to = new Date(dateTo);
      to.setHours(23, 59, 59, 999);
      conditions.push(lte(auditLogs.createdAt, to));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, countResult] = await Promise.all([
      db
        .select()
        .from(auditLogs)
        .where(where)
        .orderBy(desc(auditLogs.createdAt))
        .limit(limit)
        .offset(offset),

      db
        .select({ count: sql<number>`COUNT(*)` })
        .from(auditLogs)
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
    console.error('admin.auditlog.error', { error: String(err) });
    res.status(500).json({ error: 'Failed to fetch audit records' });
  }
}
