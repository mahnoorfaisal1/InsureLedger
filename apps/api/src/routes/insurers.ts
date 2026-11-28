import { Router } from 'express';
import { createInsurerSchema, updateInsurerStatusSchema } from '@insureledger/shared';
import { db } from '../db/client.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { recordAuditEvent } from '../services/audit.js';

export const insurersRouter = Router();

insurersRouter.use(authenticate);

insurersRouter.get('/', async (_req, res) => {
  const result = await db.query(
    `SELECT id, code, legal_name, display_name, contact_email, status, wallet_address,
            chain_insurer_id, status_reason, created_at
     FROM insurers
     ORDER BY created_at ASC`
  );
  res.json({ insurers: result.rows });
});

insurersRouter.post('/', requireRole('platform_admin'), async (req, res) => {
  const parsed = createInsurerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid insurer payload', details: parsed.error.flatten() });
    return;
  }

  const { legalName, displayName, code, walletAddress, contactEmail } = parsed.data;
  try {
    const result = await db.query<{ id: string }>(
      `INSERT INTO insurers (code, legal_name, display_name, contact_email, status, wallet_address)
       VALUES ($1, $2, $3, $4, 'active', $5)
       RETURNING *`,
      [code, legalName, displayName, contactEmail, walletAddress ?? null]
    );

    await recordAuditEvent(db, {
      actorUserId: req.user!.userId,
      actorRole: req.user!.activeRole,
      action: 'INSURER_ONBOARDED',
      targetType: 'insurer',
      targetId: result.rows[0].id,
      diff: { code, displayName },
    });

    res.status(201).json({ insurer: result.rows[0] });
  } catch (err) {
    res.status(409).json({ error: 'Insurer code already exists', detail: String(err) });
  }
});

insurersRouter.patch('/:id/status', requireRole('platform_admin'), async (req, res) => {
  const parsed = updateInsurerStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status update', details: parsed.error.flatten() });
    return;
  }

  const { status, reason } = parsed.data;
  const result = await db.query(
    `UPDATE insurers SET status = $1, status_reason = $2, updated_at = NOW()
     WHERE id = $3 RETURNING *`,
    [status, reason, req.params.id]
  );

  if (result.rows.length === 0) {
    res.status(404).json({ error: 'Insurer not found' });
    return;
  }

  await recordAuditEvent(db, {
    actorUserId: req.user!.userId,
    actorRole: req.user!.activeRole,
    insurerId: String(req.params.id),
    action: 'INSURER_STATUS_CHANGED',
    targetType: 'insurer',
    targetId: String(req.params.id),
    reason,
    diff: { status },
  });

  res.json({ insurer: result.rows[0] });
});
