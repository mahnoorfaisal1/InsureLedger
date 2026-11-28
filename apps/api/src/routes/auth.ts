import { Router } from 'express';
import { loginSchema } from '@insureledger/shared';
import { db } from '../db/client.js';
import { verifyPassword } from '../utils/crypto.js';
import { authenticate, signSessionToken } from '../middleware/auth.js';
import { recordAuditEvent } from '../services/audit.js';

export const authRouter = Router();

authRouter.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid login payload', details: parsed.error.flatten() });
    return;
  }

  const { email, password, insurerId } = parsed.data;
  const userRes = await db.query<{
    id: string;
    email: string;
    display_name: string;
    password_hash: string;
    status: string;
  }>('SELECT id, email, display_name, password_hash, status FROM users WHERE LOWER(email) = LOWER($1)', [
    email,
  ]);

  const user = userRes.rows[0];
  if (!user || user.status !== 'active') {
    res.status(401).json({ error: 'Invalid credentials' });
    return;
  }

  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) {
    res.status(401).json({ error: 'Invalid credentials' });
    return;
  }

  const rolesRes = await db.query<{
    role: string;
    insurer_id: string | null;
    insurer_name: string | null;
    insurer_code: string | null;
  }>(
    `SELECT ra.role, ra.insurer_id, i.display_name AS insurer_name, i.code AS insurer_code
     FROM role_assignments ra
     LEFT JOIN insurers i ON i.id = ra.insurer_id
     WHERE ra.user_id = $1`,
    [user.id]
  );

  const roles = rolesRes.rows;
  if (roles.length === 0) {
    res.status(403).json({ error: 'User has no assigned roles' });
    return;
  }

  const selected = insurerId
    ? roles.find((r) => r.insurer_id === insurerId) ?? roles[0]
    : roles[0];

  const sessionPayload = {
    userId: user.id,
    email: user.email,
    displayName: user.display_name,
    activeRole: selected.role,
    activeInsurerId: selected.insurer_id,
  };

  const token = signSessionToken(sessionPayload);
  res.cookie('insureledger_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 12 * 60 * 60 * 1000,
  });

  await recordAuditEvent(db, {
    actorUserId: user.id,
    actorRole: selected.role,
    insurerId: selected.insurer_id,
    action: 'AUTH_LOGIN',
    targetType: 'user',
    targetId: user.id,
    sourceIp: req.ip,
  });

  res.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      displayName: user.display_name,
      activeRole: selected.role,
      activeInsurerId: selected.insurer_id,
      roles: roles.map((r) => ({
        role: r.role,
        insurerId: r.insurer_id,
        insurerName: r.insurer_name,
        insurerCode: r.insurer_code,
      })),
    },
  });
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie('insureledger_token');
  res.json({ ok: true });
});

authRouter.get('/me', authenticate, async (req, res) => {
  const user = req.user!;
  const rolesRes = await db.query<{
    role: string;
    insurer_id: string | null;
    insurer_name: string | null;
    insurer_code: string | null;
  }>(
    `SELECT ra.role, ra.insurer_id, i.display_name AS insurer_name, i.code AS insurer_code
     FROM role_assignments ra
     LEFT JOIN insurers i ON i.id = ra.insurer_id
     WHERE ra.user_id = $1`,
    [user.userId]
  );

  res.json({
    user: {
      id: user.userId,
      email: user.email,
      displayName: user.displayName,
      activeRole: user.activeRole,
      activeInsurerId: user.activeInsurerId,
      roles: rolesRes.rows.map((r) => ({
        role: r.role,
        insurerId: r.insurer_id,
        insurerName: r.insurer_name,
        insurerCode: r.insurer_code,
      })),
    },
  });
});
