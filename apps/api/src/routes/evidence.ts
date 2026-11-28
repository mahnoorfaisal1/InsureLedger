import { Router } from 'express';
import multer from 'multer';
import { uploadEvidenceMetaSchema } from '@insureledger/shared';
import { db } from '../db/client.js';
import { authenticate, requireActiveInsurer } from '../middleware/auth.js';
import {
  MAX_EVIDENCE_BYTES,
  simulateTamperForDemo,
  storeEncryptedEvidence,
  verifyEvidenceIntegrity,
} from '../services/evidence.js';
import { recordAuditEvent } from '../services/audit.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_EVIDENCE_BYTES },
});

export const evidenceRouter = Router();
evidenceRouter.use(authenticate);

evidenceRouter.get('/claim/:claimId', async (req, res) => {
  const claimRes = await db.query<{ insurer_id: string }>(
    'SELECT insurer_id FROM claims WHERE id = $1',
    [req.params.claimId]
  );
  const claim = claimRes.rows[0];
  if (!claim) {
    res.status(404).json({ error: 'Claim not found' });
    return;
  }
  if (
    req.user!.activeRole !== 'platform_admin' &&
    claim.insurer_id !== req.user!.activeInsurerId
  ) {
    res.status(403).json({ error: 'Tenant isolation enforced: cannot access another insurer’s evidence' });
    return;
  }

  const evRes = await db.query(
    `SELECT id, owner_type, owner_id, storage_adapter, storage_cid,
            ciphertext_sha256, plaintext_sha256, media_type, byte_size,
            caption, visibility_class, created_at
     FROM evidence_objects
     WHERE owner_type = 'claim' AND owner_id = $1
     ORDER BY created_at DESC`,
    [req.params.claimId]
  );

  res.json({ evidence: evRes.rows });
});

evidenceRouter.post(
  '/upload',
  requireActiveInsurer,
  upload.single('file'),
  async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded' });
      return;
    }

    const parsed = uploadEvidenceMetaSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid evidence metadata', details: parsed.error.flatten() });
      return;
    }

    try {
      const saved = await storeEncryptedEvidence({
        insurerId: req.user!.activeInsurerId!,
        ownerType: parsed.data.ownerType,
        ownerId: parsed.data.ownerId,
        buffer: req.file.buffer,
        mediaType: req.file.mimetype,
        caption: parsed.data.caption,
        uploadedByUserId: req.user!.userId,
        visibilityClass: parsed.data.visibilityClass,
      });

      await recordAuditEvent(db, {
        actorUserId: req.user!.userId,
        actorRole: req.user!.activeRole,
        insurerId: req.user!.activeInsurerId,
        action: 'EVIDENCE_UPLOADED_ENCRYPTED',
        targetType: parsed.data.ownerType,
        targetId: parsed.data.ownerId,
        diff: { evidenceId: saved.id, ciphertextSha256: saved.ciphertext_sha256 },
      });

      res.status(201).json({ evidence: saved });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed' });
    }
  }
);

evidenceRouter.post('/:id/verify', async (req, res) => {
  try {
    const report = await verifyEvidenceIntegrity(req.params.id);
    await recordAuditEvent(db, {
      actorUserId: req.user!.userId,
      actorRole: req.user!.activeRole,
      insurerId: req.user!.activeInsurerId,
      action: 'EVIDENCE_INTEGRITY_VERIFIED',
      targetType: 'evidence',
      targetId: req.params.id,
      diff: { intact: report.intact, tampered: report.tampered },
    });
    res.json({ report });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Verification failed' });
  }
});

evidenceRouter.post('/:id/simulate-tamper', async (req, res) => {
  try {
    await simulateTamperForDemo(req.params.id);
    res.json({ ok: true, message: 'Flipped 1 byte in local encrypted ciphertext for tamper demo.' });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Failed' });
  }
});
