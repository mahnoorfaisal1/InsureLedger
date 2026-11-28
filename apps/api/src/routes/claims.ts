import crypto from 'node:crypto';
import { Router } from 'express';
import {
  approvalDecisionSchema,
  canTransitionClaimStatus,
  createClaimSchema,
  recordPaymentSchema,
  updateRepairSchema,
  type ClaimStatus,
} from '@insureledger/shared';
import { db, withTransaction } from '../db/client.js';
import { authenticate, requireActiveInsurer, requireRole } from '../middleware/auth.js';
import { recordAuditEvent } from '../services/audit.js';
import { runDuplicateScreening } from '../services/screening.js';
import { dispatchClaimToChain, enqueueChainOutbox } from '../chain/avalanche.js';
import { computeKeyedFingerprint, domainSeparatedCommitment } from '../utils/crypto.js';

export const claimsRouter = Router();

claimsRouter.use(authenticate);

claimsRouter.get('/', async (req, res) => {
  const user = req.user!;

  if (user.activeRole === 'platform_admin') {
    const result = await db.query(
      `SELECT c.id, c.local_claim_ref, c.status, c.requested_amount_minor, c.currency,
              c.chain_status, c.chain_ref, c.created_at,
              i.display_name AS insurer_name, i.code AS insurer_code,
              v.vehicle_ref, v.make, v.model, v.model_year,
              inc.occurred_at,
              (SELECT COUNT(*)::int FROM overlap_cases oc WHERE oc.new_claim_id = c.id) AS overlap_count
       FROM claims c
       JOIN insurers i ON i.id = c.insurer_id
       JOIN vehicles v ON v.id = c.vehicle_id
       JOIN incidents inc ON inc.id = c.incident_id
       ORDER BY c.created_at DESC`
    );
    res.json({ claims: result.rows });
    return;
  }

  if (user.activeRole === 'vehicle_owner') {
    const result = await db.query(
      `SELECT c.id, c.local_claim_ref, c.status, c.requested_amount_minor, c.currency,
              c.chain_status, c.chain_ref, c.created_at,
              i.display_name AS insurer_name,
              v.vehicle_ref, v.make, v.model, v.model_year,
              inc.occurred_at
       FROM claims c
       JOIN insurers i ON i.id = c.insurer_id
       JOIN vehicles v ON v.id = c.vehicle_id
       JOIN incidents inc ON inc.id = c.incident_id
       JOIN owner_vehicle_links ovl ON ovl.vehicle_id = v.id
       WHERE ovl.user_id = $1 AND ovl.verification_state = 'verified'
       ORDER BY c.created_at DESC`,
      [user.userId]
    );
    res.json({ claims: result.rows });
    return;
  }

  if (user.activeRole === 'assessor') {
    const result = await db.query(
      `SELECT c.id, c.local_claim_ref, c.status, c.requested_amount_minor, c.currency,
              c.chain_status, c.chain_ref, c.created_at,
              i.display_name AS insurer_name,
              v.vehicle_ref, v.make, v.model, v.model_year,
              inc.occurred_at
       FROM claims c
       JOIN insurers i ON i.id = c.insurer_id
       JOIN vehicles v ON v.id = c.vehicle_id
       JOIN incidents inc ON inc.id = c.incident_id
       WHERE c.assigned_assessor_user_id = $1
       ORDER BY c.created_at DESC`,
      [user.userId]
    );
    res.json({ claims: result.rows });
    return;
  }

  if (!user.activeInsurerId) {
    res.status(403).json({ error: 'No active insurer context' });
    return;
  }

  const result = await db.query(
    `SELECT c.id, c.local_claim_ref, c.status, c.requested_amount_minor, c.currency,
            c.chain_status, c.chain_ref, c.created_at,
            i.display_name AS insurer_name, i.code AS insurer_code,
            v.vehicle_ref, v.make, v.model, v.model_year,
            inc.occurred_at, inc.location_band,
            comp.decision_status, comp.approved_amount_minor, comp.payment_status, comp.paid_amount_minor,
            rep.status AS repair_status,
            (SELECT COUNT(*)::int FROM overlap_cases oc WHERE oc.new_claim_id = c.id) AS overlap_count
     FROM claims c
     JOIN insurers i ON i.id = c.insurer_id
     JOIN vehicles v ON v.id = c.vehicle_id
     JOIN incidents inc ON inc.id = c.incident_id
     LEFT JOIN compensations comp ON comp.claim_id = c.id
     LEFT JOIN repair_records rep ON rep.claim_id = c.id
     WHERE c.insurer_id = $1
     ORDER BY c.created_at DESC`,
    [user.activeInsurerId]
  );
  res.json({ claims: result.rows });
});

claimsRouter.get('/:id', async (req, res) => {
  const user = req.user!;
  const claimId = req.params.id;

  const claimRes = await db.query<{
    id: string;
    insurer_id: string;
    insurer_name: string;
    insurer_code: string;
    vehicle_id: string;
    vehicle_ref: string;
    make: string;
    model: string;
    model_year: number;
    color: string;
    local_claim_ref: string;
    status: string;
    submitted_by_user_id: string;
    assigned_assessor_user_id: string | null;
    requested_amount_minor: string;
    currency: string;
    chain_ref: string | null;
    incident_commitment: string | null;
    evidence_commitment: string | null;
    chain_status: string;
    occurred_at: string;
    timezone: string;
    date_confidence: string;
    location_band: string;
    private_incident_ref: string;
    narrative: string;
    created_at: string;
  }>(
    `SELECT c.*, i.display_name AS insurer_name, i.code AS insurer_code,
            v.vehicle_ref, v.make, v.model, v.model_year, v.color,
            inc.occurred_at, inc.timezone, inc.date_confidence, inc.location_band,
            inc.private_incident_ref, inc.narrative
     FROM claims c
     JOIN insurers i ON i.id = c.insurer_id
     JOIN vehicles v ON v.id = c.vehicle_id
     JOIN incidents inc ON inc.id = c.incident_id
     WHERE c.id = $1`,
    [claimId]
  );

  const claim = claimRes.rows[0];
  if (!claim) {
    res.status(404).json({ error: 'Claim not found' });
    return;
  }

  // Strict tenant & object-level authorization
  const isSameInsurer = user.activeInsurerId === claim.insurer_id;
  const isAssignedAssessor =
    user.activeRole === 'assessor' && claim.assigned_assessor_user_id === user.userId;

  let hasDisclosure = false;
  if (!isSameInsurer && user.activeInsurerId) {
    const disc = await db.query(
      `SELECT id FROM disclosure_requests
       WHERE target_claim_id = $1 AND requesting_insurer_id = $2
         AND status = 'approved' AND (expires_at IS NULL OR expires_at > NOW())`,
      [claimId, user.activeInsurerId]
    );
    hasDisclosure = disc.rows.length > 0;
  }

  if (!isSameInsurer && !isAssignedAssessor && !hasDisclosure) {
    res.status(403).json({
      error: 'Tenant isolation enforced: you cannot access another insurer’s private claim record.',
    });
    return;
  }

  const [damages, evidence, history, compensation, repair, overlaps, outbox] = await Promise.all([
    db.query('SELECT * FROM damage_items WHERE claim_id = $1 ORDER BY created_at ASC', [claimId]),
    db.query(
      `SELECT id, storage_adapter, storage_cid, ciphertext_sha256, plaintext_sha256,
              media_type, byte_size, caption, visibility_class, created_at
       FROM evidence_objects WHERE owner_type = 'claim' AND owner_id = $1 ORDER BY created_at ASC`,
      [claimId]
    ),
    db.query(
      `SELECT h.*, u.display_name AS actor_name
       FROM claim_status_history h
       JOIN users u ON u.id = h.actor_user_id
       WHERE h.claim_id = $1 ORDER BY h.created_at ASC`,
      [claimId]
    ),
    db.query('SELECT * FROM compensations WHERE claim_id = $1', [claimId]),
    db.query('SELECT * FROM repair_records WHERE claim_id = $1', [claimId]),
    db.query(
      `SELECT oc.*, c2.local_claim_ref AS candidate_claim_ref, i2.display_name AS candidate_insurer_name,
              inc2.occurred_at AS candidate_occurred_at
       FROM overlap_cases oc
       JOIN claims c2 ON c2.id = oc.candidate_claim_id
       JOIN insurers i2 ON i2.id = c2.insurer_id
       JOIN incidents inc2 ON inc2.id = c2.incident_id
       WHERE oc.new_claim_id = $1
       ORDER BY oc.score DESC`,
      [claimId]
    ),
    db.query('SELECT * FROM chain_outbox WHERE aggregate_id = $1 ORDER BY created_at DESC', [claimId]),
  ]);

  res.json({
    claim,
    damageItems: damages.rows,
    evidence: evidence.rows,
    statusHistory: history.rows,
    compensation: compensation.rows[0] ?? null,
    repair: repair.rows[0] ?? null,
    overlapCases: overlaps.rows,
    chainOutbox: outbox.rows,
  });
});

claimsRouter.post(
  '/',
  requireRole('insurer_admin', 'claims_officer', 'vehicle_owner'),
  requireActiveInsurer,
  async (req, res) => {
    const parsed = createClaimSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid claim payload', details: parsed.error.flatten() });
      return;
    }

    const data = parsed.data;
    const insurerId = req.user!.activeInsurerId!;

    const vehRes = await db.query<{ id: string; vehicle_ref: string }>(
      'SELECT id, vehicle_ref FROM vehicles WHERE id = $1',
      [data.vehicleId]
    );
    if (vehRes.rows.length === 0) {
      res.status(404).json({ error: 'Vehicle not found' });
      return;
    }
    const vehicle = vehRes.rows[0];

    const localClaimRef = `CLM-${new Date().getFullYear()}-${crypto
      .randomBytes(3)
      .toString('hex')
      .toUpperCase()}`;
    const incidentFp = computeKeyedFingerprint(
      'INCIDENT',
      `${data.incidentOccurredAt.slice(0, 10)}|${data.incidentLocationBand}|${data.privateIncidentRef}`
    );
    const incidentCommitment = domainSeparatedCommitment(
      'INCIDENT',
      vehicle.vehicle_ref,
      data.incidentOccurredAt.slice(0, 10),
      incidentFp
    );
    const initialStatus: ClaimStatus = data.submitImmediately ? 'under_review' : 'draft';

    const created = await withTransaction(async (tx) => {
      const incRes = await tx.query<{ id: string }>(
        `INSERT INTO incidents (
          vehicle_id, reporting_insurer_id, occurred_at, timezone, date_confidence,
          location_band, private_incident_ref, normalized_incident_fingerprint,
          narrative, reported_by_user_id
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        RETURNING id`,
        [
          vehicle.id,
          insurerId,
          data.incidentOccurredAt,
          data.incidentTimezone,
          data.dateConfidence,
          data.incidentLocationBand,
          data.privateIncidentRef,
          incidentFp,
          data.narrative,
          req.user!.userId,
        ]
      );
      const incidentId = incRes.rows[0].id;

      const claimRes = await tx.query<{ id: string }>(
        `INSERT INTO claims (
          insurer_id, vehicle_id, incident_id, local_claim_ref, status,
          submitted_by_user_id, requested_amount_minor, currency, incident_commitment
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING id`,
        [
          insurerId,
          vehicle.id,
          incidentId,
          localClaimRef,
          initialStatus,
          req.user!.userId,
          data.requestedAmountMinor,
          data.currency,
          incidentCommitment,
        ]
      );
      const claimId = claimRes.rows[0].id;

      for (const item of data.damageItems) {
        await tx.query(
          `INSERT INTO damage_items (
            claim_id, component_code, side, location_detail, damage_type,
            severity, description, estimated_cost_minor
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            claimId,
            item.componentCode,
            item.side,
            item.locationDetail,
            item.damageType,
            item.severity,
            item.description,
            item.estimatedCostMinor ?? 0,
          ]
        );
      }

      await tx.query(
        `INSERT INTO claim_status_history (claim_id, prior_status, new_status, actor_user_id, reason_code)
         VALUES ($1, NULL, $2, $3, 'CLAIM_CREATED')`,
        [claimId, initialStatus, req.user!.userId]
      );

      await tx.query(
        `INSERT INTO compensations (claim_id, insurer_id, currency) VALUES ($1, $2, $3)`,
        [claimId, insurerId, data.currency]
      );

      await tx.query(
        `INSERT INTO repair_records (claim_id, insurer_id, currency) VALUES ($1, $2, $3)`,
        [claimId, insurerId, data.currency]
      );

      await recordAuditEvent(tx, {
        actorUserId: req.user!.userId,
        actorRole: req.user!.activeRole,
        insurerId,
        action: 'CLAIM_CREATED',
        targetType: 'claim',
        targetId: claimId,
        diff: { localClaimRef, status: initialStatus },
      });

      let screening = null;
      if (data.submitImmediately) {
        screening = await runDuplicateScreening(tx, claimId);
      }

      return { claimId, localClaimRef, screening };
    });

    await enqueueChainOutbox({
      idempotencyKey: `claim-register-${created.claimId}`,
      eventType: 'ClaimRegistered',
      aggregateType: 'claim',
      aggregateId: created.claimId,
      payload: {
        claimId: created.claimId,
        vehicleRef: vehicle.vehicle_ref,
        incidentCommitment,
      },
      payloadHash: incidentCommitment,
    });

    res.status(201).json(created);
  }
);

claimsRouter.post('/:id/screen', requireActiveInsurer, async (req, res) => {
  const screening = await withTransaction((tx) => runDuplicateScreening(tx, String(req.params.id)));
  res.json({ screening });
});

claimsRouter.post('/:id/submit-chain', requireActiveInsurer, async (req, res) => {
  const claimId = String(req.params.id);
  const claimRes = await db.query<{ insurer_id: string }>(
    'SELECT insurer_id FROM claims WHERE id = $1',
    [claimId]
  );
  const claim = claimRes.rows[0];
  if (!claim) {
    res.status(404).json({ error: 'Claim not found' });
    return;
  }
  if (claim.insurer_id !== req.user!.activeInsurerId) {
    res.status(403).json({ error: 'Cannot submit another insurer’s claim to chain' });
    return;
  }
  const result = await dispatchClaimToChain(claimId);
  res.json(result);
});

claimsRouter.post(
  '/:id/decision',
  requireRole('approver', 'insurer_admin'),
  requireActiveInsurer,
  async (req, res) => {
    const parsed = approvalDecisionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid decision payload', details: parsed.error.flatten() });
      return;
    }

    const data = parsed.data;
    const claimRes = await db.query<{
      id: string;
      insurer_id: string;
      status: ClaimStatus;
      submitted_by_user_id: string;
    }>('SELECT id, insurer_id, status, submitted_by_user_id FROM claims WHERE id = $1', [
      req.params.id,
    ]);

    const claim = claimRes.rows[0];
    if (!claim) {
      res.status(404).json({ error: 'Claim not found' });
      return;
    }
    if (claim.insurer_id !== req.user!.activeInsurerId) {
      res.status(403).json({ error: 'Tenant isolation enforced' });
      return;
    }
    if (claim.submitted_by_user_id === req.user!.userId) {
      res.status(403).json({
        error: 'Separation of duties: an approver cannot approve or decide their own submitted claim.',
      });
      return;
    }
    if (!canTransitionClaimStatus(claim.status, data.decision)) {
      res.status(400).json({
        error: `Invalid state transition from '${claim.status}' to '${data.decision}'`,
      });
      return;
    }

    await withTransaction(async (tx) => {
      await tx.query('UPDATE claims SET status = $1, updated_at = NOW() WHERE id = $2', [
        data.decision,
        claim.id,
      ]);

      await tx.query(
        `INSERT INTO claim_status_history (
          claim_id, prior_status, new_status, actor_user_id, reason_code, rationale
        ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [claim.id, claim.status, data.decision, req.user!.userId, data.reasonCode, data.rationale]
      );

      if (data.decision === 'approved') {
        await tx.query(
          `UPDATE compensations
           SET decision_status = 'approved',
               approved_amount_minor = $1,
               currency = $2,
               decision_maker_user_id = $3,
               decision_rationale = $4,
               decided_at = NOW(),
               updated_at = NOW()
           WHERE claim_id = $5`,
          [
            data.approvedAmountMinor ?? 0,
            data.currency,
            req.user!.userId,
            data.rationale,
            claim.id,
          ]
        );
      } else if (data.decision === 'rejected') {
        await tx.query(
          `UPDATE compensations
           SET decision_status = 'rejected', decision_maker_user_id = $1,
               decision_rationale = $2, decided_at = NOW(), updated_at = NOW()
           WHERE claim_id = $3`,
          [req.user!.userId, data.rationale, claim.id]
        );
      }

      await recordAuditEvent(tx, {
        actorUserId: req.user!.userId,
        actorRole: req.user!.activeRole,
        insurerId: claim.insurer_id,
        action: `CLAIM_${data.decision.toUpperCase()}`,
        targetType: 'claim',
        targetId: claim.id,
        reason: data.rationale,
      });
    });

    res.json({ ok: true, status: data.decision });
  }
);

claimsRouter.post(
  '/:id/payment',
  requireRole('approver', 'insurer_admin'),
  requireActiveInsurer,
  async (req, res) => {
    const parsed = recordPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment payload', details: parsed.error.flatten() });
      return;
    }
    const data = parsed.data;
    const claimRes = await db.query<{ id: string; insurer_id: string; status: ClaimStatus }>(
      'SELECT id, insurer_id, status FROM claims WHERE id = $1',
      [req.params.id]
    );
    const claim = claimRes.rows[0];
    if (!claim || claim.insurer_id !== req.user!.activeInsurerId) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const paymentStatus =
      data.action === 'reverse' ? 'reversed' : data.action === 'recover' ? 'recovered' : 'paid';

    await withTransaction(async (tx) => {
      await tx.query(
        `UPDATE compensations
         SET payment_status = $1, paid_amount_minor = $2, paid_at = NOW(),
             external_payment_ref_tokenized = $3, updated_at = NOW()
         WHERE claim_id = $4`,
        [paymentStatus, data.paidAmountMinor, data.externalPaymentRef, claim.id]
      );
      if (paymentStatus === 'paid' && canTransitionClaimStatus(claim.status, 'paid')) {
        await tx.query(`UPDATE claims SET status = 'paid', updated_at = NOW() WHERE id = $1`, [
          claim.id,
        ]);
      }
    });

    res.json({ ok: true, paymentStatus });
  }
);

claimsRouter.post('/:id/repair', requireActiveInsurer, async (req, res) => {
  const parsed = updateRepairSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid repair payload', details: parsed.error.flatten() });
    return;
  }
  const data = parsed.data;
  const invoiceFp = data.invoiceReference
    ? computeKeyedFingerprint(
        'INVOICE',
        `${data.shopName ?? ''}|${data.invoiceReference}|${data.invoiceAmountMinor ?? 0}`
      )
    : null;

  await db.query(
    `UPDATE repair_records
     SET status = $1,
         shop_name = COALESCE($2, shop_name),
         invoice_reference = COALESCE($3, invoice_reference),
         normalized_invoice_fingerprint = COALESCE($4, normalized_invoice_fingerprint),
         invoice_amount_minor = COALESCE($5, invoice_amount_minor),
         notes = COALESCE($6, notes),
         verification_status = CASE WHEN $1 = 'verified' THEN 'verified' ELSE verification_status END,
         completed_at = CASE WHEN $1 IN ('completed', 'verified') THEN NOW() ELSE completed_at END,
         updated_at = NOW()
     WHERE claim_id = $7 AND insurer_id = $8`,
    [
      data.status,
      data.shopName ?? null,
      data.invoiceReference ?? null,
      invoiceFp,
      data.invoiceAmountMinor ?? null,
      data.notes ?? null,
      req.params.id,
      req.user!.activeInsurerId,
    ]
  );

  res.json({ ok: true });
});
