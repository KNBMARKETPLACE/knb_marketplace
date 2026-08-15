/**
 * PUT /api/admin/users/:id/role
 *
 * Update a user's role.
 * Role: OWNER only — this is a sensitive privilege escalation operation.
 *
 * Body: { role: string }
 *
 * Restrictions:
 *   - Cannot demote the last OWNER (would lock out the system).
 *   - Cannot change your own role (prevents accidental self-lockout).
 */

import type { Request, Response } from 'express';
import { z } from 'zod';
import { db } from '../../../../../db/client.js';
import { users } from '../../../../../db/schema.js';
import { and, eq, ne, sql } from 'drizzle-orm';
import { writeAuditLog, auditContext } from '../../../../../admin/audit.js';

const VALID_ROLES = [
  'OWNER',
  'ORDER_MANAGER',
  'MARKETING_MANAGER',
  'CUSTOMER_SUPPORT',
  'INVENTORY_VIEWER',
  'CUSTOMER',
] as const;

const paramsSchema = z.object({
  id: z.string().uuid(),
});

const bodySchema = z.object({
  role: z.enum(VALID_ROLES),
});

export default async function handler(req: Request, res: Response): Promise<void> {
  const paramsParsed = paramsSchema.safeParse(req.params);
  if (!paramsParsed.success) {
    res.status(400).json({ error: 'Invalid user ID' });
    return;
  }

  const bodyParsed = bodySchema.safeParse(req.body);
  if (!bodyParsed.success) {
    res.status(400).json({ error: 'Validation failed', details: bodyParsed.error.flatten() });
    return;
  }

  const { id } = paramsParsed.data;
  const { role: newRole } = bodyParsed.data;
  const { actorId, ipAddress } = auditContext(req);

  // Prevent self-role-change
  if (actorId === id) {
    res.status(403).json({ error: 'Cannot change your own role' });
    return;
  }

  try {
    const [target] = await db
      .select({ id: users.id, role: users.role, email: users.email })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    if (!target) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    // Prevent demoting the last OWNER
    if (target.role === 'OWNER' && newRole !== 'OWNER') {
      const [ownerCount] = await db
        .select({ count: sql<number>`COUNT(*)` })
        .from(users)
        .where(and(eq(users.role, 'OWNER'), ne(users.id, id)));

      if (Number(ownerCount?.count ?? 0) === 0) {
        res.status(422).json({ error: 'Cannot demote the last OWNER — assign another OWNER first' });
        return;
      }
    }

    await db
      .update(users)
      .set({ role: newRole, updatedAt: new Date() })
      .where(eq(users.id, id));

    await writeAuditLog({
      actorId,
      action: 'USER_ROLE_UPDATE',
      resource: 'users',
      resourceId: id,
      ipAddress,
      diff: { before: { role: target.role }, after: { role: newRole } },
    });

    res.json({ ok: true, userId: id, role: newRole });
  } catch (err) {
    console.error('admin.users.role.error', { id, error: String(err) });
    res.status(500).json({ error: 'Failed to update user role' });
  }
}
