import { Router } from 'express';
import { db } from '../db/client.js';
import { authenticate } from '../middleware/auth.js';
import { dispatchClaimToChain, getChainStatus } from '../chain/avalanche.js';

export const chainRouter = Router();
chainRouter.use(authenticate);

chainRouter.get('/status', async (_req, res) => {
  const status = await getChainStatus();
  res.json(status);
});

chainRouter.get('/outbox', async (_req, res) => {
  const result = await db.query(
    `SELECT co.*, c.local_claim_ref
     FROM chain_outbox co
     LEFT JOIN claims c ON c.id = co.aggregate_id
     ORDER BY co.created_at DESC
     LIMIT 50`
  );
  res.json({ outbox: result.rows });
});

chainRouter.post('/outbox/:claimId/dispatch', async (req, res) => {
  const result = await dispatchClaimToChain(req.params.claimId);
  res.json(result);
});

chainRouter.get('/audit', async (req, res) => {
  const user = req.user!;
  const isAdmin = user.activeRole === 'platform_admin';
  const result = await db.query(
    `SELECT a.*, u.display_name AS actor_name, i.display_name AS insurer_name
     FROM audit_events a
     LEFT JOIN users u ON u.id = a.actor_user_id
     LEFT JOIN insurers i ON i.id = a.insurer_id
     ${isAdmin ? '' : 'WHERE a.insurer_id = $1 OR a.insurer_id IS NULL'}
     ORDER BY a.created_at DESC
     LIMIT 100`,
    isAdmin ? [] : [user.activeInsurerId]
  );
  res.json({ events: result.rows });
});
