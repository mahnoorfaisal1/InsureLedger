import { Router } from 'express';
import {
  crossInsurerQuerySchema,
  requestDisclosureSchema,
  resolveOverlapCaseSchema,
  respondDisclosureSchema,
} from '@insureledger/shared';
import { db, withTransaction } from '../db/client.js';
import { authenticate, requireActiveInsurer, requireRole } from '../middleware/auth.js';
import { recordAuditEvent } from '../services/audit.js';

export const verificationRouter = Router();
verificationRouter.use(authenticate);

/**
 * Cross-insurer verification query:
 * Returns ONLY permitted consortium screening attributes (no VIN, no owner identity,
 * no private narrative, no private notes, no payment account details).
 */
verificationRouter.post('/cross-insurer', requireActiveInsurer, async (req, res) => {
  const parsed = crossInsurerQuerySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid query', details: parsed.error.flatten() });
    return;
  }

  const { vehicleRef, purpose } = parsed.data;
  const vehRes = await db.query<{
    id: string;
    vehicle_ref: string;
    make: string;
    model: string;
    model_year: number;
  }>('SELECT id, vehicle_ref, make, model, model_year FROM vehicles WHERE vehicle_ref = $1', [
    vehicleRef,
  ]);

  if (vehRes.rows.length === 0) {
    res.json({
      disclosureStatus: 'no_matching_records',
      vehicleRef,
      purpose,
      records: [],
    });
    return;
  }

  const vehicle = vehRes.rows[0];
  const claimsRes = await db.query<{
    id: string;
    insurer_id: string;
    insurer_name: string;
    insurer_code: string;
    local_claim_ref: string;
    status: string;
    chain_status: string;
    chain_ref: string | null;
    occurred_at: string;
    date_confidence: string;
    payment_status: string | null;
    repair_status: string | null;
  }>(
    `SELECT c.id, c.insurer_id, i.display_name AS insurer_name, i.code AS insurer_code,
            c.local_claim_ref, c.status, c.chain_status, c.chain_ref,
            inc.occurred_at, inc.date_confidence,
            comp.payment_status, rep.status AS repair_status
     FROM claims c
     JOIN insurers i ON i.id = c.insurer_id
     JOIN incidents inc ON inc.id = c.incident_id
     LEFT JOIN compensations comp ON comp.claim_id = c.id
     LEFT JOIN repair_records rep ON rep.claim_id = c.id
     WHERE c.vehicle_id = $1 AND c.status <> 'draft'
     ORDER BY inc.occurred_at DESC`,
    [vehicle.id]
  );

  const records = await Promise.all(
    claimsRes.rows.map(async (c) => {
      const dmg = await db.query<{ component_code: string; side: string; damage_type: string; severity: string }>(
        `SELECT component_code, side, damage_type, severity FROM damage_items WHERE claim_id = $1`,
        [c.id]
      );
      const evCount = await db.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM evidence_objects WHERE owner_type = 'claim' AND owner_id = $1`,
        [c.id]
      );
      return {
        claimId: c.id,
        sourceInsurer: c.insurer_name,
        sourceInsurerCode: c.insurer_code,
        isOwnInsurer: c.insurer_id === req.user!.activeInsurerId,
        consortiumClaimRef: c.local_claim_ref,
        incidentDateBand: new Date(c.occurred_at).toISOString().slice(0, 10),
        dateConfidence: c.date_confidence,
        claimStatus: c.status,
        paymentStatus: c.payment_status ?? 'unpaid',
        repairStatus: c.repair_status ?? 'not_started',
        chainStatus: c.chain_status,
        chainRef: c.chain_ref,
        evidenceCount: evCount.rows[0]?.cnt ?? 0,
        components: dmg.rows,
      };
    })
  );

  await recordAuditEvent(db, {
    actorUserId: req.user!.userId,
    actorRole: req.user!.activeRole,
    insurerId: req.user!.activeInsurerId,
    action: 'CROSS_INSURER_VERIFICATION_QUERY',
    targetType: 'vehicle',
    targetId: vehicle.id,
    reason: purpose,
    diff: { vehicleRef, matchCount: records.length },
  });

  const hasExternalMatches = records.some((r) => !r.isOwnInsurer);
  const disclosureStatus =
    records.length === 0
      ? 'no_matching_records'
      : hasExternalMatches
        ? 'investigation_required'
        : 'potential_matches_found';

  res.json({
    disclosureStatus,
    vehicle: {
      vehicleRef: vehicle.vehicle_ref,
      make: vehicle.make,
      model: vehicle.model,
      year: vehicle.model_year,
    },
    purpose,
    records,
  });
});

verificationRouter.get('/investigations', async (req, res) => {
  const user = req.user!;
  const whereClause =
    user.activeRole === 'platform_admin'
      ? ''
      : 'WHERE oc.insurer_id = $1';
  const params = user.activeRole === 'platform_admin' ? [] : [user.activeInsurerId];

  const result = await db.query(
    `SELECT oc.*,
            nc.local_claim_ref AS new_claim_ref, nc.status AS new_claim_status,
            nc.requested_amount_minor AS new_requested_amount_minor,
            ni.display_name AS new_insurer_name,
            ninc.occurred_at AS new_occurred_at, ninc.location_band AS new_location_band,
            cc.local_claim_ref AS candidate_claim_ref, cc.status AS candidate_claim_status,
            ci.display_name AS candidate_insurer_name,
            cinc.occurred_at AS candidate_occurred_at, cinc.location_band AS candidate_location_band,
            ccomp.payment_status AS candidate_payment_status,
            ccomp.approved_amount_minor AS candidate_approved_amount_minor,
            crep.status AS candidate_repair_status,
            v.vehicle_ref, v.make, v.model, v.model_year,
            nd.component_code AS new_component_code, nd.side AS new_side, nd.damage_type AS new_damage_type,
            cd.component_code AS candidate_component_code, cd.side AS candidate_side, cd.damage_type AS candidate_damage_type,
            ru.display_name AS resolved_by_name
     FROM overlap_cases oc
     JOIN claims nc ON nc.id = oc.new_claim_id
     JOIN insurers ni ON ni.id = nc.insurer_id
     JOIN incidents ninc ON ninc.id = nc.incident_id
     JOIN claims cc ON cc.id = oc.candidate_claim_id
     JOIN insurers ci ON ci.id = cc.insurer_id
     JOIN incidents cinc ON cinc.id = cc.incident_id
     JOIN vehicles v ON v.id = nc.vehicle_id
     LEFT JOIN compensations ccomp ON ccomp.claim_id = cc.id
     LEFT JOIN repair_records crep ON crep.claim_id = cc.id
     LEFT JOIN damage_items nd ON nd.id = oc.new_damage_item_id
     LEFT JOIN damage_items cd ON cd.id = oc.candidate_damage_item_id
     LEFT JOIN users ru ON ru.id = oc.resolved_by_user_id
     ${whereClause}
     ORDER BY oc.created_at DESC`,
    params
  );

  res.json({ investigations: result.rows });
});

verificationRouter.post(
  '/investigations/:id/resolve',
  requireRole('platform_admin', 'insurer_admin', 'claims_officer', 'approver'),
  async (req, res) => {
    const parsed = resolveOverlapCaseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid resolution payload', details: parsed.error.flatten() });
      return;
    }

    const { outcome, rationale, isAppeal } = parsed.data;
    const status = isAppeal ? 'appealed' : 'resolved';

    const existing = await db.query<{ id: string; insurer_id: string }>(
      'SELECT id, insurer_id FROM overlap_cases WHERE id = $1',
      [req.params.id]
    );
    if (existing.rows.length === 0) {
      res.status(404).json({ error: 'Investigation case not found' });
      return;
    }
    if (
      req.user!.activeRole !== 'platform_admin' &&
      existing.rows[0].insurer_id !== req.user!.activeInsurerId
    ) {
      res.status(403).json({ error: 'Tenant isolation enforced' });
      return;
    }

    const updated = await withTransaction(async (tx) => {
      const resRow = await tx.query(
        `UPDATE overlap_cases
         SET outcome = $1, rationale = $2, investigation_status = $3,
             resolved_by_user_id = $4, resolved_at = NOW(), updated_at = NOW()
         WHERE id = $5
         RETURNING *`,
        [outcome, rationale, status, req.user!.userId, req.params.id]
      );

      await recordAuditEvent(tx, {
        actorUserId: req.user!.userId,
        actorRole: req.user!.activeRole,
        insurerId: req.user!.activeInsurerId,
        action: isAppeal ? 'OVERLAP_CASE_APPEALED' : 'OVERLAP_CASE_RESOLVED',
        targetType: 'overlap_case',
        targetId: String(req.params.id),
        reason: rationale,
        diff: { outcome, status },
      });

      return resRow.rows[0];
    });

    res.json({ investigation: updated });
  }
);

verificationRouter.post('/disclosures', requireActiveInsurer, async (req, res) => {
  const parsed = requestDisclosureSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid disclosure request', details: parsed.error.flatten() });
    return;
  }

  const { targetClaimId, overlapCaseId, reason } = parsed.data;
  const targetRes = await db.query<{ insurer_id: string }>(
    'SELECT insurer_id FROM claims WHERE id = $1',
    [targetClaimId]
  );
  if (targetRes.rows.length === 0) {
    res.status(404).json({ error: 'Target claim not found' });
    return;
  }

  const inserted = await db.query(
    `INSERT INTO disclosure_requests (
      requesting_insurer_id, source_insurer_id, target_claim_id, overlap_case_id,
      requested_by_user_id, reason
    ) VALUES ($1, $2, $3, $4, $5, $6)
    RETURNING *`,
    [
      req.user!.activeInsurerId,
      targetRes.rows[0].insurer_id,
      targetClaimId,
      overlapCaseId ?? null,
      req.user!.userId,
      reason,
    ]
  );

  res.status(201).json({ disclosure: inserted.rows[0] });
});

verificationRouter.get('/disclosures', requireActiveInsurer, async (req, res) => {
  const result = await db.query(
    `SELECT d.*, ri.display_name AS requesting_insurer_name, si.display_name AS source_insurer_name,
            c.local_claim_ref AS target_claim_ref
     FROM disclosure_requests d
     JOIN insurers ri ON ri.id = d.requesting_insurer_id
     JOIN insurers si ON si.id = d.source_insurer_id
     JOIN claims c ON c.id = d.target_claim_id
     WHERE d.requesting_insurer_id = $1 OR d.source_insurer_id = $1
     ORDER BY d.created_at DESC`,
    [req.user!.activeInsurerId]
  );
  res.json({ disclosures: result.rows });
});

verificationRouter.post('/disclosures/:id/respond', requireActiveInsurer, async (req, res) => {
  const parsed = respondDisclosureSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid response', details: parsed.error.flatten() });
    return;
  }

  const { approved, scopeSummary, expiresInHours } = parsed.data;
  const status = approved ? 'approved' : 'denied';
  const result = await db.query(
    `UPDATE disclosure_requests
     SET status = $1, scope_summary = $2, responded_by_user_id = $3,
         responded_at = NOW(),
         expires_at = NOW() + ($4 || ' hours')::INTERVAL
     WHERE id = $5 AND source_insurer_id = $6
     RETURNING *`,
    [status, scopeSummary, req.user!.userId, String(expiresInHours), req.params.id, req.user!.activeInsurerId]
  );
  if (result.rows.length === 0) {
    res.status(404).json({ error: 'Disclosure request not found or unauthorized' });
    return;
  }
  res.json({ disclosure: result.rows[0] });
});
