import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { db } from '../db/client.js';
import {
  decryptBufferAesGcm,
  encryptBufferAesGcm,
  sha256Hex,
} from '../utils/crypto.js';

export const ALLOWED_EVIDENCE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'text/plain',
]);

export const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024; // 10 MB

export async function storeEncryptedEvidence(params: {
  insurerId: string;
  ownerType: 'claim' | 'assessment' | 'repair';
  ownerId: string;
  buffer: Buffer;
  mediaType: string;
  caption?: string;
  uploadedByUserId: string;
  visibilityClass?: string;
}) {
  if (!ALLOWED_EVIDENCE_MIME_TYPES.has(params.mediaType)) {
    throw new Error(`Unsupported evidence media type: ${params.mediaType}`);
  }
  if (params.buffer.byteLength > MAX_EVIDENCE_BYTES) {
    throw new Error(`Evidence file exceeds 10MB limit`);
  }

  const plaintextSha256 = sha256Hex(params.buffer);
  const { ciphertext, ivHex, authTagHex } = encryptBufferAesGcm(
    params.buffer,
    config.evidenceEncryptionKey
  );
  const ciphertextSha256 = sha256Hex(ciphertext);
  const storageCid = `local-enc-${ciphertextSha256.slice(0, 32)}`;

  fs.mkdirSync(config.localEvidenceDir, { recursive: true });
  const filePath = path.join(config.localEvidenceDir, `${storageCid}.bin`);
  fs.writeFileSync(filePath, ciphertext);

  const res = await db.query<{
    id: string;
    storage_cid: string;
    ciphertext_sha256: string;
    plaintext_sha256: string;
    created_at: string;
  }>(
    `INSERT INTO evidence_objects (
      insurer_id, owner_type, owner_id, storage_adapter, storage_cid,
      ciphertext_sha256, plaintext_sha256, media_type, byte_size,
      encryption_iv, encryption_auth_tag, caption, uploaded_by_user_id, visibility_class
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
    RETURNING id, storage_cid, ciphertext_sha256, plaintext_sha256, created_at`,
    [
      params.insurerId,
      params.ownerType,
      params.ownerId,
      config.evidenceStorageAdapter,
      storageCid,
      ciphertextSha256,
      plaintextSha256,
      params.mediaType,
      params.buffer.byteLength,
      ivHex,
      authTagHex,
      params.caption ?? null,
      params.uploadedByUserId,
      params.visibilityClass ?? 'insurer_private',
    ]
  );

  return res.rows[0];
}

export interface EvidenceIntegrityReport {
  evidenceId: string;
  storageAdapter: string;
  storageCid: string;
  intact: boolean;
  tampered: boolean;
  storedCiphertextSha256: string;
  actualCiphertextSha256: string | null;
  storedPlaintextSha256: string;
  actualPlaintextSha256: string | null;
  reason: string;
}

export async function verifyEvidenceIntegrity(
  evidenceId: string
): Promise<EvidenceIntegrityReport> {
  const res = await db.query<{
    id: string;
    storage_adapter: string;
    storage_cid: string;
    ciphertext_sha256: string;
    plaintext_sha256: string;
    encryption_iv: string;
    encryption_auth_tag: string;
  }>(
    `SELECT id, storage_adapter, storage_cid, ciphertext_sha256, plaintext_sha256,
            encryption_iv, encryption_auth_tag
     FROM evidence_objects WHERE id = $1`,
    [evidenceId]
  );

  const row = res.rows[0];
  if (!row) {
    throw new Error('Evidence object not found');
  }

  const filePath = path.join(config.localEvidenceDir, `${row.storage_cid}.bin`);
  if (!fs.existsSync(filePath)) {
    return {
      evidenceId: row.id,
      storageAdapter: row.storage_adapter,
      storageCid: row.storage_cid,
      intact: false,
      tampered: true,
      storedCiphertextSha256: row.ciphertext_sha256,
      actualCiphertextSha256: null,
      storedPlaintextSha256: row.plaintext_sha256,
      actualPlaintextSha256: null,
      reason: 'Encrypted evidence object is missing from storage.',
    };
  }

  const storedBytes = fs.readFileSync(filePath);
  const actualCiphertextSha256 = sha256Hex(storedBytes);

  if (actualCiphertextSha256 !== row.ciphertext_sha256) {
    return {
      evidenceId: row.id,
      storageAdapter: row.storage_adapter,
      storageCid: row.storage_cid,
      intact: false,
      tampered: true,
      storedCiphertextSha256: row.ciphertext_sha256,
      actualCiphertextSha256,
      storedPlaintextSha256: row.plaintext_sha256,
      actualPlaintextSha256: null,
      reason: 'TAMPER DETECTED: Ciphertext SHA-256 digest mismatch against stored commitment.',
    };
  }

  try {
    const plaintext = decryptBufferAesGcm(
      storedBytes,
      row.encryption_iv,
      row.encryption_auth_tag,
      config.evidenceEncryptionKey
    );
    const actualPlaintextSha256 = sha256Hex(plaintext);
    const matches = actualPlaintextSha256 === row.plaintext_sha256;
    return {
      evidenceId: row.id,
      storageAdapter: row.storage_adapter,
      storageCid: row.storage_cid,
      intact: matches,
      tampered: !matches,
      storedCiphertextSha256: row.ciphertext_sha256,
      actualCiphertextSha256,
      storedPlaintextSha256: row.plaintext_sha256,
      actualPlaintextSha256,
      reason: matches
        ? 'Verified: Ciphertext and decrypted plaintext SHA-256 digests match stored commitments.'
        : 'TAMPER DETECTED: Plaintext SHA-256 mismatch.',
    };
  } catch {
    return {
      evidenceId: row.id,
      storageAdapter: row.storage_adapter,
      storageCid: row.storage_cid,
      intact: false,
      tampered: true,
      storedCiphertextSha256: row.ciphertext_sha256,
      actualCiphertextSha256,
      storedPlaintextSha256: row.plaintext_sha256,
      actualPlaintextSha256: null,
      reason: 'TAMPER DETECTED: AES-256-GCM authentication tag verification failed.',
    };
  }
}

export async function simulateTamperForDemo(evidenceId: string): Promise<void> {
  const res = await db.query<{ storage_cid: string }>(
    'SELECT storage_cid FROM evidence_objects WHERE id = $1',
    [evidenceId]
  );
  const row = res.rows[0];
  if (!row) throw new Error('Evidence object not found');
  const filePath = path.join(config.localEvidenceDir, `${row.storage_cid}.bin`);
  const bytes = fs.readFileSync(filePath);
  if (bytes.length > 0) {
    bytes[0] = bytes[0] ^ 0xff;
    fs.writeFileSync(filePath, bytes);
  }
}
