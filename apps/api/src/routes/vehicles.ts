import { Router } from 'express';
import { registerVehicleSchema } from '@insureledger/shared';
import { db, withTransaction } from '../db/client.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import {
  computeVinCommitment,
  encryptJsonVault,
  generateVehicleRef,
  normalizeVin,
} from '../utils/crypto.js';
import { recordAuditEvent } from '../services/audit.js';

export const vehiclesRouter = Router();

vehiclesRouter.use(authenticate);

vehiclesRouter.get('/', async (req, res) => {
  const user = req.user!;
  if (user.activeRole === 'vehicle_owner') {
    const result = await db.query(
      `SELECT v.id, v.vehicle_ref, v.make, v.model, v.model_year, v.color, v.verification_state, v.created_at
       FROM vehicles v
       JOIN owner_vehicle_links ovl ON ovl.vehicle_id = v.id
       WHERE ovl.user_id = $1 AND ovl.verification_state = 'verified'
       ORDER BY v.created_at DESC`,
      [user.userId]
    );
    res.json({ vehicles: result.rows });
    return;
  }

  const result = await db.query(
    `SELECT id, vehicle_ref, make, model, model_year, color, verification_state, chain_ref, created_at
     FROM vehicles
     ORDER BY created_at DESC`
  );
  res.json({ vehicles: result.rows });
});

vehiclesRouter.post(
  '/',
  requireRole('platform_admin', 'insurer_admin', 'claims_officer', 'vehicle_owner'),
  async (req, res) => {
    const parsed = registerVehicleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid vehicle payload', details: parsed.error.flatten() });
      return;
    }

    const data = parsed.data;
    const normalizedVin = normalizeVin(data.vin);
    const vinCommitment = computeVinCommitment(normalizedVin);

    // Check if vehicle already exists by keyed HMAC commitment (identity resolution!)
    const existing = await db.query(
      `SELECT id, vehicle_ref, make, model, model_year, color, verification_state
       FROM vehicles WHERE vin_commitment = $1`,
      [vinCommitment]
    );

    if (existing.rows.length > 0) {
      res.status(200).json({
        vehicle: existing.rows[0],
        resolvedExisting: true,
        message: 'Resolved to existing consortium vehicle_ref via keyed VIN commitment.',
      });
      return;
    }

    const vehicleRef = generateVehicleRef();
    const vault = encryptJsonVault({
      vin: normalizedVin,
      registrationPlate: data.registrationPlate.toUpperCase(),
    });

    const vehicle = await withTransaction(async (tx) => {
      const vRes = await tx.query<{ id: string }>(
        `INSERT INTO vehicles (
          vehicle_ref, vin_commitment, make, model, model_year, color,
          verification_state, created_by_user_id
        ) VALUES ($1, $2, $3, $4, $5, $6, 'verified', $7)
        RETURNING id, vehicle_ref, make, model, model_year, color, verification_state, created_at`,
        [
          vehicleRef,
          vinCommitment,
          data.make,
          data.model,
          data.year,
          data.color,
          req.user!.userId,
        ]
      );
      const created = vRes.rows[0];

      await tx.query(
        `INSERT INTO vehicle_identity_mappings (
          vehicle_id, encrypted_identity_payload, identity_iv, identity_auth_tag,
          verification_method, verified_by_user_id
        ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          created.id,
          vault.encryptedPayload,
          vault.ivHex,
          vault.authTagHex,
          data.verificationMethod,
          req.user!.userId,
        ]
      );

      if (data.ownerUserId || req.user!.activeRole === 'vehicle_owner') {
        await tx.query(
          `INSERT INTO owner_vehicle_links (user_id, vehicle_id, verification_state)
           VALUES ($1, $2, 'verified') ON CONFLICT DO NOTHING`,
          [data.ownerUserId ?? req.user!.userId, created.id]
        );
      }

      await recordAuditEvent(tx, {
        actorUserId: req.user!.userId,
        actorRole: req.user!.activeRole,
        insurerId: req.user!.activeInsurerId,
        action: 'VEHICLE_REGISTERED',
        targetType: 'vehicle',
        targetId: created.id,
        diff: { vehicleRef, make: data.make, model: data.model, year: data.year },
      });

      return created;
    });

    res.status(201).json({ vehicle, resolvedExisting: false });
  }
);
