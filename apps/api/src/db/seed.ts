import { pathToFileURL } from 'node:url';
import { db, withTransaction } from './client.js';
import { runMigrations } from './migrate.js';
import {
  computeKeyedFingerprint,
  computeVinCommitment,
  domainSeparatedCommitment,
  encryptJsonVault,
  hashPassword,
} from '../utils/crypto.js';
import { runDuplicateScreening } from '../services/screening.js';
import { storeEncryptedEvidence } from '../services/evidence.js';
import { enqueueChainOutbox } from '../chain/avalanche.js';

export async function seedDatabaseIfEmpty(): Promise<void> {
  const existing = await db.query<{ cnt: number }>('SELECT COUNT(*)::int AS cnt FROM insurers');
  if ((existing.rows[0]?.cnt ?? 0) > 0) {
    return;
  }
  await seedDatabase();
}

export async function seedDatabase(): Promise<void> {
  console.log('[seed] Seeding InsureLedger synthetic consortium data...');
  const passwordHash = await hashPassword('DemoPass123!');

  const seeded = await withTransaction(async (tx) => {
    // 1. Three Consortium Insurers
    const ins1 = (
      await tx.query<{ id: string }>(
        `INSERT INTO insurers (code, legal_name, display_name, contact_email, status, wallet_address)
         VALUES ('APEX', 'ApexShield Motor Insurance Ltd.', 'ApexShield Insurance', 'consortium@apexshield.example', 'active', '0x1111111111111111111111111111111111111111')
         RETURNING id`
      )
    ).rows[0].id;

    const ins2 = (
      await tx.query<{ id: string }>(
        `INSERT INTO insurers (code, legal_name, display_name, contact_email, status, wallet_address)
         VALUES ('MERIDIAN', 'Meridian Mutual Assurance Corp.', 'Meridian Mutual', 'claims@meridian.example', 'active', '0x2222222222222222222222222222222222222222')
         RETURNING id`
      )
    ).rows[0].id;

    const ins3 = (
      await tx.query<{ id: string }>(
        `INSERT INTO insurers (code, legal_name, display_name, contact_email, status, wallet_address)
         VALUES ('CRESTLINE', 'Crestline Casualty Group Inc.', 'Crestline Casualty', 'verify@crestline.example', 'active', '0x3333333333333333333333333333333333333333')
         RETURNING id`
      )
    ).rows[0].id;

    // 2. Demo Users
    const createUser = async (
      email: string,
      displayName: string,
      role: string,
      insurerId: string | null
    ) => {
      const uRes = await tx.query<{ id: string }>(
        `INSERT INTO users (email, display_name, password_hash, status)
         VALUES ($1, $2, $3, 'active') RETURNING id`,
        [email, displayName, passwordHash]
      );
      const userId = uRes.rows[0].id;
      if (insurerId) {
        await tx.query(
          `INSERT INTO insurer_memberships (user_id, insurer_id, status) VALUES ($1, $2, 'active')`,
          [userId, insurerId]
        );
      }
      await tx.query(
        `INSERT INTO role_assignments (user_id, insurer_id, role) VALUES ($1, $2, $3)`,
        [userId, insurerId, role]
      );
      return userId;
    };

    const platformAdminId = await createUser(
      'admin@insureledger.example',
      'Maya Lin (Consortium Admin)',
      'platform_admin',
      null
    );
    const apexOfficerId = await createUser(
      'officer@apexshield.example',
      'Marcus Vance (ApexShield Officer)',
      'claims_officer',
      ins1
    );
    const apexApproverId = await createUser(
      'approver@apexshield.example',
      'Elena Rostova (ApexShield Approver)',
      'approver',
      ins1
    );
    const meridianOfficerId = await createUser(
      'officer@meridian.example',
      'David Park (Meridian Officer)',
      'claims_officer',
      ins2
    );
    const meridianApproverId = await createUser(
      'approver@meridian.example',
      'Sarah Jenkins (Meridian Approver)',
      'approver',
      ins2
    );
    const crestlineOfficerId = await createUser(
      'officer@crestline.example',
      'Omar Farooq (Crestline Officer)',
      'claims_officer',
      ins3
    );
    const ownerUserId = await createUser(
      'owner@example.com',
      'Jordan Rivera (Vehicle Owner)',
      'vehicle_owner',
      null
    );

    // 3. Synthetic Vehicles
    const createVehicle = async (
      vehicleRef: string,
      vin: string,
      plate: string,
      make: string,
      model: string,
      year: number,
      color: string
    ) => {
      const vinCommitment = computeVinCommitment(vin);
      const vRes = await tx.query<{ id: string }>(
        `INSERT INTO vehicles (vehicle_ref, vin_commitment, make, model, model_year, color, verification_state, created_by_user_id)
         VALUES ($1, $2, $3, $4, $5, $6, 'verified', $7) RETURNING id`,
        [vehicleRef, vinCommitment, make, model, year, color, apexOfficerId]
      );
      const vid = vRes.rows[0].id;
      const vault = encryptJsonVault({ vin, registrationPlate: plate });
      await tx.query(
        `INSERT INTO vehicle_identity_mappings (vehicle_id, encrypted_identity_payload, identity_iv, identity_auth_tag, verification_method, verified_by_user_id)
         VALUES ($1, $2, $3, $4, 'synthetic_registry', $5)`,
        [vid, vault.encryptedPayload, vault.ivHex, vault.authTagHex, apexOfficerId]
      );
      await tx.query(
        `INSERT INTO owner_vehicle_links (user_id, vehicle_id, verification_state) VALUES ($1, $2, 'verified')`,
        [ownerUserId, vid]
      );
      return vid;
    };

    const vehAlphaId = await createVehicle(
      'VEH-8F2A9C104B',
      '1HGBH41JXMN109186',
      'SIM-4029',
      'Toyota',
      'Camry XSE',
      2024,
      'Midnight Silver'
    );
    const vehBetaId = await createVehicle(
      'VEH-3D7E11B89A',
      '2HGFG3B54CH501234',
      'SIM-8812',
      'Honda',
      'Civic Touring',
      2023,
      'Pearl White'
    );
    const vehGammaId = await createVehicle(
      'VEH-9C4B22E71F',
      '5YJ3E1EA8NF123987',
      'SIM-7741',
      'Tesla',
      'Model 3',
      2024,
      'Deep Blue'
    );

    // Helper to insert incident + claim + damage
    const insertClaim = async (opts: {
      insurerId: string;
      vehicleId: string;
      vehicleRef: string;
      ref: string;
      status: string;
      submittedBy: string;
      occurredAt: string;
      locationBand: string;
      incRef: string;
      narrative: string;
      requestedMinor: number;
      approvedMinor?: number;
      paidMinor?: number;
      repairStatus?: string;
      damage: {
        componentCode: string;
        side: string;
        locationDetail: string;
        damageType: string;
        severity: string;
        description: string;
      };
    }) => {
      const fp = computeKeyedFingerprint(
        'INCIDENT',
        `${opts.occurredAt.slice(0, 10)}|${opts.locationBand}|${opts.incRef}`
      );
      const incCommit = domainSeparatedCommitment(
        'INCIDENT',
        opts.vehicleRef,
        opts.occurredAt.slice(0, 10),
        fp
      );
      const incId = (
        await tx.query<{ id: string }>(
          `INSERT INTO incidents (vehicle_id, reporting_insurer_id, occurred_at, location_band, private_incident_ref, normalized_incident_fingerprint, narrative, reported_by_user_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
          [
            opts.vehicleId,
            opts.insurerId,
            opts.occurredAt,
            opts.locationBand,
            opts.incRef,
            fp,
            opts.narrative,
            opts.submittedBy,
          ]
        )
      ).rows[0].id;

      const claimId = (
        await tx.query<{ id: string }>(
          `INSERT INTO claims (insurer_id, vehicle_id, incident_id, local_claim_ref, status, submitted_by_user_id, requested_amount_minor, incident_commitment)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
          [
            opts.insurerId,
            opts.vehicleId,
            incId,
            opts.ref,
            opts.status,
            opts.submittedBy,
            opts.requestedMinor,
            incCommit,
          ]
        )
      ).rows[0].id;

      await tx.query(
        `INSERT INTO damage_items (claim_id, component_code, side, location_detail, damage_type, severity, description, estimated_cost_minor)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          claimId,
          opts.damage.componentCode,
          opts.damage.side,
          opts.damage.locationDetail,
          opts.damage.damageType,
          opts.damage.severity,
          opts.damage.description,
          opts.requestedMinor,
        ]
      );

      await tx.query(
        `INSERT INTO compensations (claim_id, insurer_id, decision_status, approved_amount_minor, payment_status, paid_amount_minor)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          claimId,
          opts.insurerId,
          opts.approvedMinor ? 'approved' : 'pending',
          opts.approvedMinor ?? 0,
          opts.paidMinor ? 'paid' : 'unpaid',
          opts.paidMinor ?? 0,
        ]
      );

      await tx.query(
        `INSERT INTO repair_records (claim_id, insurer_id, status, shop_name)
         VALUES ($1, $2, $3, $4)`,
        [
          claimId,
          opts.insurerId,
          opts.repairStatus ?? 'not_started',
          opts.repairStatus === 'verified' ? 'Metro Certified Collision Center' : null,
        ]
      );

      await tx.query(
        `INSERT INTO claim_status_history (claim_id, prior_status, new_status, actor_user_id, reason_code)
         VALUES ($1, NULL, $2, $3, 'SEED_INITIAL')`,
        [claimId, opts.status, opts.submittedBy]
      );

      return { claimId, incCommit };
    };

    // SCENARIO 1: Legitimate Repeat-Component Damage (Repaired 120 days prior)
    const c1 = await insertClaim({
      insurerId: ins1,
      vehicleId: vehAlphaId,
      vehicleRef: 'VEH-8F2A9C104B',
      ref: 'CLM-2026-APX101',
      status: 'repaired',
      submittedBy: apexOfficerId,
      occurredAt: '2026-07-10T14:30:00Z',
      locationBand: 'North Metro District',
      incRef: 'APX-INC-9001',
      narrative: 'Low-speed parking lot impact to front bumper. Fully repaired and verified.',
      requestedMinor: 215000,
      approvedMinor: 210000,
      paidMinor: 210000,
      repairStatus: 'verified',
      damage: {
        componentCode: 'FRONT_BUMPER',
        side: 'front',
        locationDetail: 'Lower front bumper fascia',
        damageType: 'crack',
        severity: 'moderate',
        description: 'Cracked lower front bumper cover from bollard contact; OEM replacement completed.',
      },
    });

    const c2 = await insertClaim({
      insurerId: ins2,
      vehicleId: vehAlphaId,
      vehicleRef: 'VEH-8F2A9C104B',
      ref: 'CLM-2026-MER204',
      status: 'under_review',
      submittedBy: meridianOfficerId,
      occurredAt: '2026-11-12T09:15:00Z',
      locationBand: 'Harbor Expressway',
      incRef: 'MER-INC-4412',
      narrative: 'Separate highway debris strike on front bumper 4 months after prior repaired claim.',
      requestedMinor: 268000,
      damage: {
        componentCode: 'FRONT_BUMPER',
        side: 'front',
        locationDetail: 'Upper front grille and bumper',
        damageType: 'dent',
        severity: 'moderate',
        description: 'New impact dent on upper front bumper from road debris; distinct incident.',
      },
    });

    // SCENARIO 2: High-Priority Potential Duplicate Claim (Same component, 5 days apart, prior PAID & unrepaired)
    const c3 = await insertClaim({
      insurerId: ins1,
      vehicleId: vehBetaId,
      vehicleRef: 'VEH-3D7E11B89A',
      ref: 'CLM-2026-APX309',
      status: 'paid',
      submittedBy: apexOfficerId,
      occurredAt: '2026-11-20T18:00:00Z',
      locationBand: 'Downtown Sector 4',
      incRef: 'APX-INC-7721',
      narrative: 'Rear-end collision at traffic light; rear bumper crushed. Compensation paid out.',
      requestedMinor: 340000,
      approvedMinor: 340000,
      paidMinor: 340000,
      repairStatus: 'not_started',
      damage: {
        componentCode: 'REAR_BUMPER',
        side: 'rear',
        locationDetail: 'Center rear bumper & absorber',
        damageType: 'crush',
        severity: 'severe',
        description: 'Crushed center rear bumper and reinforcement bar from rear-end collision.',
      },
    });

    const c4 = await insertClaim({
      insurerId: ins2,
      vehicleId: vehBetaId,
      vehicleRef: 'VEH-3D7E11B89A',
      ref: 'CLM-2026-MER518',
      status: 'under_review',
      submittedBy: meridianOfficerId,
      occurredAt: '2026-11-23T16:45:00Z',
      locationBand: 'Downtown Sector 4',
      incRef: 'MER-INC-8890',
      narrative: 'Reported rear bumper crush in Downtown Sector 4.',
      requestedMinor: 355000,
      damage: {
        componentCode: 'REAR_BUMPER',
        side: 'rear',
        locationDetail: 'Center rear bumper & absorber',
        damageType: 'crush',
        severity: 'severe',
        description: 'Crushed center rear bumper and reinforcement bar.',
      },
    });

    // Insurer 3 clean claim
    const c5 = await insertClaim({
      insurerId: ins3,
      vehicleId: vehGammaId,
      vehicleRef: 'VEH-9C4B22E71F',
      ref: 'CLM-2026-CRS701',
      status: 'approved',
      submittedBy: crestlineOfficerId,
      occurredAt: '2026-11-18T11:20:00Z',
      locationBand: 'Westside Ring Road',
      incRef: 'CRS-INC-1102',
      narrative: 'Side mirror and left front door scrape in tight garage.',
      requestedMinor: 185000,
      approvedMinor: 180000,
      damage: {
        componentCode: 'LEFT_FRONT_DOOR',
        side: 'left',
        locationDetail: 'Driver door outer skin',
        damageType: 'scratch',
        severity: 'minor',
        description: 'Deep clear-coat scratch along left front door panel.',
      },
    });

    // Run duplicate screening on c2 and c4 so overlap_cases are pre-populated!
    await runDuplicateScreening(tx, c2.claimId);
    await runDuplicateScreening(tx, c4.claimId);

    return {
      platformAdminId,
      apexOfficerId,
      apexApproverId,
      meridianOfficerId,
      meridianApproverId,
      crestlineOfficerId,
      ins1,
      ins2,
      ins3,
      c1,
      c2,
      c3,
      c4,
      c5,
    };
  });

  // Seed encrypted evidence objects for c3 and c4 (using same synthetic photo bytes on c3/c4 or distinct for c2)
  const sampleEvidenceBytes = Buffer.from(
    'INSURELEDGER-SYNTHETIC-EVIDENCE-IMAGE-BYTES-REAR-BUMPER-V1',
    'utf8'
  );
  await storeEncryptedEvidence({
    insurerId: seeded.ins1,
    ownerType: 'claim',
    ownerId: seeded.c3.claimId,
    buffer: sampleEvidenceBytes,
    mediaType: 'image/png',
    caption: 'Rear bumper crush inspection photo (ApexShield)',
    uploadedByUserId: seeded.apexOfficerId,
  });
  await storeEncryptedEvidence({
    insurerId: seeded.ins2,
    ownerType: 'claim',
    ownerId: seeded.c4.claimId,
    buffer: sampleEvidenceBytes,
    mediaType: 'image/png',
    caption: 'Submitted rear bumper damage photo (Meridian)',
    uploadedByUserId: seeded.meridianOfficerId,
  });
  await storeEncryptedEvidence({
    insurerId: seeded.ins2,
    ownerType: 'claim',
    ownerId: seeded.c2.claimId,
    buffer: Buffer.from('INSURELEDGER-NEW-FRONT-BUMPER-DEBRIS-STRIKE-2026-11-12', 'utf8'),
    mediaType: 'image/png',
    caption: 'Highway debris impact on upper front grille',
    uploadedByUserId: seeded.meridianOfficerId,
  });

  // Re-run screening on c4 now that evidence exists so Evidence Digest Similarity signal triggers!
  await withTransaction((tx) => runDuplicateScreening(tx, seeded.c4.claimId));

  // Enqueue outbox records
  for (const item of [seeded.c1, seeded.c2, seeded.c3, seeded.c4, seeded.c5]) {
    await enqueueChainOutbox({
      idempotencyKey: `claim-register-${item.claimId}`,
      eventType: 'ClaimRegistered',
      aggregateType: 'claim',
      aggregateId: item.claimId,
      payload: { claimId: item.claimId, incidentCommitment: item.incCommit },
      payloadHash: item.incCommit,
    });
  }

  console.log('[seed] Synthetic consortium seed complete.');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  runMigrations()
    .then(() => seedDatabase())
    .then(() => {
      console.log('[seed] Done.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[seed] Failed:', err);
      process.exit(1);
    });
}
