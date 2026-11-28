import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { keccak256, stringToHex, concatHex, toHex } from 'viem';
import { config } from '../config.js';

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function normalizeVin(vin: string): string {
  return vin.trim().toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g, '');
}

export function computeVinCommitment(vin: string): string {
  const normalized = normalizeVin(vin);
  return crypto
    .createHmac('sha256', config.vehicleHmacKey)
    .update(`INSURELEDGER:VIN:V1:${normalized}`)
    .digest('hex');
}

export function generateVehicleRef(): string {
  return `VEH-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
}

export function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function computeKeyedFingerprint(domain: string, value: string): string {
  return crypto
    .createHmac('sha256', config.vehicleHmacKey)
    .update(`INSURELEDGER:${domain}:V1:${value.trim().toLowerCase()}`)
    .digest('hex');
}

function parseAesKey(hexOrString: string): Buffer {
  if (/^[0-9a-fA-F]{64}$/.test(hexOrString)) {
    return Buffer.from(hexOrString, 'hex');
  }
  return crypto.createHash('sha256').update(hexOrString).digest();
}

export function encryptBufferAesGcm(
  plaintext: Buffer,
  keyMaterial: string
): { ciphertext: Buffer; ivHex: string; authTagHex: string } {
  const key = parseAesKey(keyMaterial);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: encrypted,
    ivHex: iv.toString('hex'),
    authTagHex: authTag.toString('hex'),
  };
}

export function decryptBufferAesGcm(
  ciphertext: Buffer,
  ivHex: string,
  authTagHex: string,
  keyMaterial: string
): Buffer {
  const key = parseAesKey(keyMaterial);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function encryptJsonVault(payload: unknown): {
  encryptedPayload: string;
  ivHex: string;
  authTagHex: string;
} {
  const buf = Buffer.from(JSON.stringify(payload), 'utf8');
  const res = encryptBufferAesGcm(buf, config.identityVaultKey);
  return {
    encryptedPayload: res.ciphertext.toString('base64'),
    ivHex: res.ivHex,
    authTagHex: res.authTagHex,
  };
}

export function decryptJsonVault<T>(
  encryptedPayload: string,
  ivHex: string,
  authTagHex: string
): T {
  const buf = decryptBufferAesGcm(
    Buffer.from(encryptedPayload, 'base64'),
    ivHex,
    authTagHex,
    config.identityVaultKey
  );
  return JSON.parse(buf.toString('utf8')) as T;
}

export function domainSeparatedCommitment(domain: string, ...parts: string[]): `0x${string}` {
  const prefix = stringToHex(`INSURELEDGER:${domain}:V1:`);
  const encodedParts = parts.map((p) => stringToHex(`|${p}`));
  return keccak256(concatHex([prefix, ...encodedParts]));
}

export function bytes32FromString(value: string): `0x${string}` {
  return keccak256(toHex(value));
}
