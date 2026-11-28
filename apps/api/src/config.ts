
import dotenv from 'dotenv';
import path from 'node:path';

const rootDir = process.env.NETLIFY
  ? process.cwd()
  : path.resolve(process.cwd());

dotenv.config({ path: path.join(rootDir, '.env') });
dotenv.config({ path: path.join(rootDir, 'apps/api/.env') });

const databaseUrl = process.env.DATABASE_URL ?? '';

let databaseHost = 'DATABASE_URL MISSING';

if (databaseUrl) {
  try {
    databaseHost = new URL(databaseUrl).hostname;
  } catch {
    databaseHost = 'INVALID DATABASE_URL FORMAT';
  }
}

console.log('[DB CONFIG] Host:', databaseHost);

export const config = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 4000),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:3000',
  rootDir,

  databaseUrl,
  usePglite:
    process.env.USE_PGLITE === 'true' ||
    !databaseUrl ||
    process.env.NODE_ENV === 'test',

  pgliteDataDir:
    process.env.NODE_ENV === 'test'
      ? 'memory://'
      : path.resolve(rootDir, process.env.PGLITE_DATA_DIR ?? './database/pglite-data'),

  sessionSecret: process.env.SESSION_SECRET ?? 'dev-session-secret-change-me-32-chars-min',
  vehicleHmacKey: process.env.VEHICLE_HMAC_KEY ?? 'dev-vehicle-hmac-key-change-me-32-chars',

  evidenceEncryptionKey:
    process.env.EVIDENCE_ENCRYPTION_KEY ??
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',

  identityVaultKey:
    process.env.IDENTITY_VAULT_KEY ??
    'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',

  evidenceStorageAdapter: (process.env.EVIDENCE_STORAGE_ADAPTER ?? 'local_encrypted') as
    | 'local_encrypted'
    | 'pinata'
    | 'ipfs_http',

  localEvidenceDir: path.resolve(
    rootDir,
    process.env.LOCAL_EVIDENCE_DIR ?? './storage/encrypted-evidence'
  ),

  blockchainNetwork: (process.env.BLOCKCHAIN_NETWORK ?? 'fuji') as
    | 'anvil'
    | 'fuji'
    | 'disabled',

  fujiRpcUrl:
    process.env.AVALANCHE_FUJI_RPC_URL ??
    'https://api.avax-test.network/ext/bc/C/rpc',

  fujiChainId: Number(process.env.AVALANCHE_FUJI_CHAIN_ID ?? 43113),

  fujiExplorerUrl:
    process.env.AVALANCHE_FUJI_EXPLORER_URL ??
    'https://testnet.snowtrace.io',

  anvilRpcUrl: process.env.ANVIL_RPC_URL ?? 'http://127.0.0.1:8545',
  anvilChainId: Number(process.env.ANVIL_CHAIN_ID ?? 31337),
  chainWriterPrivateKey: process.env.CHAIN_WRITER_PRIVATE_KEY ?? '',
  registryAddress: process.env.INSURELEDGER_REGISTRY_ADDRESS ?? '',
};
