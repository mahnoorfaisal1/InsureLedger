import type { OverlapPriority, SignalMatch } from '@insureledger/shared';
import type { DbClient } from '../db/client.js';

interface ClaimRow {
  id: string;
  insurer_id: string;
  insurer_name: string;
  vehicle_id: string;
  local_claim_ref: string;
  status: string;
  requested_amount_minor: string;
  occurred_at: string;
  location_band: string;
  normalized_incident_fingerprint: string;
  approved_amount_minor: string | null;
  paid_amount_minor: string | null;
  payment_status: string | null;
  repair_status: string | null;
  invoice_fp: string | null;
}

interface DamageRow {
  id: string;
  claim_id: string;
  component_code: string;
  side: string;
  damage_type: string;
  severity: string;
  description: string;
}

export interface ScreeningResult {
  newClaimId: string;
  casesCreated: number;
  highestPriority: OverlapPriority | 'none';
  cases: Array<{
    id: string;
    candidateClaimId: string;
    candidateClaimRef: string;
    candidateInsurerName: string;
    score: number;
    priority: OverlapPriority;
    signals: SignalMatch[];
  }>;
}

export function classifyPriority(score: number): OverlapPriority {
  if (score >= 65) return 'high_priority';
  if (score >= 35) return 'review_required';
  return 'low';
}

export async function runDuplicateScreening(
  client: DbClient,
  newClaimId: string
): Promise<ScreeningResult> {
  const newClaimRes = await client.query<ClaimRow>(
    `SELECT c.id, c.insurer_id, i.display_name AS insurer_name, c.vehicle_id,
            c.local_claim_ref, c.status, c.requested_amount_minor,
            inc.occurred_at, inc.location_band, inc.normalized_incident_fingerprint,
            comp.approved_amount_minor, comp.paid_amount_minor, comp.payment_status,
            rep.status AS repair_status, rep.normalized_invoice_fingerprint AS invoice_fp
     FROM claims c
     JOIN insurers i ON i.id = c.insurer_id
     JOIN incidents inc ON inc.id = c.incident_id
     LEFT JOIN compensations comp ON comp.claim_id = c.id
     LEFT JOIN repair_records rep ON rep.claim_id = c.id
     WHERE c.id = $1`,
    [newClaimId]
  );

  const newClaim = newClaimRes.rows[0];
  if (!newClaim) {
    throw new Error(`Claim not found for screening: ${newClaimId}`);
  }

  const newDamagesRes = await client.query<DamageRow>(
    `SELECT id, claim_id, component_code, side, damage_type, severity, description
     FROM damage_items WHERE claim_id = $1`,
    [newClaimId]
  );
  const newDamages = newDamagesRes.rows;

  const priorClaimsRes = await client.query<ClaimRow>(
    `SELECT c.id, c.insurer_id, i.display_name AS insurer_name, c.vehicle_id,
            c.local_claim_ref, c.status, c.requested_amount_minor,
            inc.occurred_at, inc.location_band, inc.normalized_incident_fingerprint,
            comp.approved_amount_minor, comp.paid_amount_minor, comp.payment_status,
            rep.status AS repair_status, rep.normalized_invoice_fingerprint AS invoice_fp
     FROM claims c
     JOIN insurers i ON i.id = c.insurer_id
     JOIN incidents inc ON inc.id = c.incident_id
     LEFT JOIN compensations comp ON comp.claim_id = c.id
     LEFT JOIN repair_records rep ON rep.claim_id = c.id
     WHERE c.vehicle_id = $1 AND c.id <> $2 AND c.status <> 'draft'
     ORDER BY inc.occurred_at DESC`,
    [newClaim.vehicle_id, newClaimId]
  );

  const newEvRes = await client.query<{ plaintext_sha256: string }>(
    `SELECT plaintext_sha256 FROM evidence_objects WHERE owner_type = 'claim' AND owner_id = $1`,
    [newClaimId]
  );
  const newEvidenceHashes = new Set(newEvRes.rows.map((r) => r.plaintext_sha256));

  const createdCases: ScreeningResult['cases'] = [];

  for (const prior of priorClaimsRes.rows) {
    const priorDamagesRes = await client.query<DamageRow>(
      `SELECT id, claim_id, component_code, side, damage_type, severity, description
       FROM damage_items WHERE claim_id = $1`,
      [prior.id]
    );
    const priorDamages = priorDamagesRes.rows;

    const priorEvRes = await client.query<{ plaintext_sha256: string }>(
      `SELECT plaintext_sha256 FROM evidence_objects WHERE owner_type = 'claim' AND owner_id = $1`,
      [prior.id]
    );
    const priorEvidenceHashes = new Set(priorEvRes.rows.map((r) => r.plaintext_sha256));

    // Find best matching damage pair (or compare claim-level)
    let matchedNewDamage: DamageRow | undefined;
    let matchedPriorDamage: DamageRow | undefined;

    for (const nd of newDamages) {
      for (const pd of priorDamages) {
        if (nd.component_code === pd.component_code) {
          matchedNewDamage = nd;
          matchedPriorDamage = pd;
          break;
        }
      }
      if (matchedNewDamage) break;
    }

    const signals: SignalMatch[] = [];
    let totalScore = 0;

    // 1. Vehicle identity prerequisite
    signals.push({
      signalName: 'Vehicle Reference Match',
      weight: 10,
      score: 10,
      maxScore: 10,
      explanation: 'Both claims resolve to the same pseudonymous consortium vehicle_ref (prerequisite only, not proof of duplication).',
    });
    totalScore += 10;

    // 2. Component & geometry
    if (matchedNewDamage && matchedPriorDamage) {
      const sameSide = matchedNewDamage.side === matchedPriorDamage.side;
      const sameType = matchedNewDamage.damage_type === matchedPriorDamage.damage_type;
      const compScore = 15 + (sameSide ? 5 : 0) + (sameType ? 5 : 0);
      totalScore += compScore;
      signals.push({
        signalName: 'Component & Damage Geometry',
        weight: 25,
        score: compScore,
        maxScore: 25,
        explanation: `Matched component ${matchedNewDamage.component_code} (${sameSide ? 'same side' : 'different side'}, ${sameType ? 'same damage type' : 'different damage type'}).`,
      });
    } else {
      signals.push({
        signalName: 'Component & Damage Geometry',
        weight: 25,
        score: 0,
        maxScore: 25,
        explanation: 'No overlapping vehicle component codes between these two claims.',
      });
    }

    // 3. Incident Chronology
    const newDate = new Date(newClaim.occurred_at).getTime();
    const priorDate = new Date(prior.occurred_at).getTime();
    const daysApart = Math.abs(newDate - priorDate) / (1000 * 60 * 60 * 24);
    let chronoScore = 0;
    let chronoExplanation = '';
    if (daysApart <= 3) {
      chronoScore = 25;
      chronoExplanation = `Incidents occurred only ${daysApart.toFixed(1)} days apart — strong temporal proximity requiring review.`;
    } else if (daysApart <= 21) {
      chronoScore = 15;
      chronoExplanation = `Incidents occurred ${daysApart.toFixed(0)} days apart — moderate temporal proximity.`;
    } else {
      chronoScore = 0;
      chronoExplanation = `Incidents are ${daysApart.toFixed(0)} days apart — distinct later incident chronology supports separate loss.`;
    }
    totalScore += chronoScore;
    signals.push({
      signalName: 'Incident Chronology',
      weight: 25,
      score: chronoScore,
      maxScore: 25,
      explanation: chronoExplanation,
    });

    // 4. Incident Fingerprint / Location
    const sameFp = newClaim.normalized_incident_fingerprint === prior.normalized_incident_fingerprint;
    const sameLoc =
      newClaim.location_band.trim().toLowerCase() === prior.location_band.trim().toLowerCase();
    const fpScore = sameFp ? 15 : sameLoc ? 8 : 0;
    totalScore += fpScore;
    signals.push({
      signalName: 'Incident Reference & Location',
      weight: 15,
      score: fpScore,
      maxScore: 15,
      explanation: sameFp
        ? 'Normalized incident fingerprint matches prior incident.'
        : sameLoc
          ? `Same geographic location band (${prior.location_band}), different incident reference.`
          : 'Distinct incident reference and location band.',
    });

    // 5. Repair History (Critical: repaired prior damage reduces duplication concern!)
    const wasRepaired = prior.repair_status === 'completed' || prior.repair_status === 'verified';
    let repairScore = 0;
    let repairExplanation = '';
    if (wasRepaired) {
      repairScore = -10;
      repairExplanation =
        'Prior claim has verified/completed repair record — supports legitimate new damage to a repaired component.';
    } else if (matchedNewDamage) {
      repairScore = 12;
      repairExplanation = `Prior claim repair status is '${prior.repair_status ?? 'not_started'}' — unrepaired prior damage increases overlap concern.`;
    } else {
      repairScore = 0;
      repairExplanation = 'No component overlap with unrepaired prior damage.';
    }
    totalScore += repairScore;
    signals.push({
      signalName: 'Prior Repair History',
      weight: 12,
      score: repairScore,
      maxScore: 12,
      explanation: repairExplanation,
    });

    // 6. Prior Compensation & Payment State
    const priorPaid = prior.payment_status === 'paid';
    const compPayScore =
      priorPaid && matchedNewDamage && !wasRepaired
        ? 15
        : prior.approved_amount_minor && !wasRepaired
          ? 6
          : 0;
    totalScore += compPayScore;
    signals.push({
      signalName: 'Prior Compensation & Payment',
      weight: 15,
      score: compPayScore,
      maxScore: 15,
      explanation:
        priorPaid && !wasRepaired
          ? 'Prior claim compensation was already PAID and repair is not verified — requires human verification to prevent double recovery.'
          : priorPaid && wasRepaired
            ? 'Prior claim was paid and repair was verified complete — no double-recovery penalty.'
            : 'Prior claim has not been paid out yet.',
    });

    // 7. Evidence / Invoice Fingerprint Similarity
    let sharedEvidence = false;
    for (const h of newEvidenceHashes) {
      if (priorEvidenceHashes.has(h)) sharedEvidence = true;
    }
    const evScore = sharedEvidence ? 20 : 0;
    totalScore += evScore;
    signals.push({
      signalName: 'Evidence Digest Similarity',
      weight: 20,
      score: evScore,
      maxScore: 20,
      explanation: sharedEvidence
        ? 'Identical evidence SHA-256 digest detected across both claims!'
        : 'Distinct evidence files uploaded for each claim.',
    });

    const clampedScore = Math.max(0, Math.min(100, totalScore));
    const priority = classifyPriority(clampedScore);

    // Create an investigation case whenever component matches OR score >= 35
    if (matchedNewDamage || clampedScore >= 35) {
      const existing = await client.query<{ id: string }>(
        `SELECT id FROM overlap_cases WHERE new_claim_id = $1 AND candidate_claim_id = $2`,
        [newClaimId, prior.id]
      );
      if (existing.rows.length === 0) {
        const insRes = await client.query<{ id: string }>(
          `INSERT INTO overlap_cases (
            new_claim_id, new_damage_item_id, candidate_claim_id, candidate_damage_item_id,
            insurer_id, score, priority, signals_json, investigation_status
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'open')
          RETURNING id`,
          [
            newClaimId,
            matchedNewDamage?.id ?? null,
            prior.id,
            matchedPriorDamage?.id ?? null,
            newClaim.insurer_id,
            clampedScore,
            priority,
            JSON.stringify(signals),
          ]
        );
        createdCases.push({
          id: insRes.rows[0].id,
          candidateClaimId: prior.id,
          candidateClaimRef: prior.local_claim_ref,
          candidateInsurerName: prior.insurer_name,
          score: clampedScore,
          priority,
          signals,
        });
      }
    }
  }

  let highestPriority: ScreeningResult['highestPriority'] = 'none';
  if (createdCases.some((c) => c.priority === 'high_priority')) highestPriority = 'high_priority';
  else if (createdCases.some((c) => c.priority === 'review_required')) highestPriority = 'review_required';
  else if (createdCases.length > 0) highestPriority = 'low';

  return {
    newClaimId,
    casesCreated: createdCases.length,
    highestPriority,
    cases: createdCases,
  };
}
