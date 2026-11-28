import { createPublicClient, createWalletClient, http, type Address, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { avalancheFuji, foundry } from 'viem/chains';
import { config } from '../config.js';
import { db } from '../db/client.js';
import { bytes32FromString } from '../utils/crypto.js';

export const REGISTRY_MINIMAL_ABI = [
  {
    type: 'function',
    name: 'registerInsurer',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'insurerId', type: 'bytes32' },
      { name: 'walletAddress', type: 'address' },
      { name: 'activateImmediately', type: 'bool' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'isInsurerActive',
    stateMutability: 'view',
    inputs: [{ name: 'insurerId', type: 'bytes32' }],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'registerVehicleReference',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'vehicleRef', type: 'bytes32' },
      { name: 'insurerId', type: 'bytes32' },
      { name: 'identityCommitment', type: 'bytes32' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'registerClaim',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'claimId', type: 'bytes32' },
      { name: 'insurerId', type: 'bytes32' },
      { name: 'vehicleRef', type: 'bytes32' },
      { name: 'incidentCommitment', type: 'bytes32' },
      { name: 'evidenceCommitment', type: 'bytes32' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'recordDamageCommitment',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'claimId', type: 'bytes32' },
      { name: 'damageId', type: 'bytes32' },
      { name: 'componentCode', type: 'bytes32' },
      { name: 'damageCommitment', type: 'bytes32' },
    ],
    outputs: [],
  },
] as const;

function getChainAndRpc() {
  if (config.blockchainNetwork === 'anvil') {
    return { chain: foundry, rpcUrl: config.anvilRpcUrl, explorerUrl: '' };
  }
  return { chain: avalancheFuji, rpcUrl: config.fujiRpcUrl, explorerUrl: config.fujiExplorerUrl };
}

export function isChainConfigured(): boolean {
  return (
    config.blockchainNetwork !== 'disabled' &&
    /^0x[0-9a-fA-F]{64}$/.test(config.chainWriterPrivateKey) &&
    /^0x[0-9a-fA-F]{40}$/.test(config.registryAddress)
  );
}

export async function getChainStatus() {
  const { chain, rpcUrl, explorerUrl } = getChainAndRpc();
  const configured = isChainConfigured();
  let writerAddress: string | null = null;
  if (/^0x[0-9a-fA-F]{64}$/.test(config.chainWriterPrivateKey)) {
    writerAddress = privateKeyToAccount(config.chainWriterPrivateKey as Hex).address;
  }

  let latestBlock: string | null = null;
  let rpcConnected = false;

  if (config.blockchainNetwork !== 'disabled') {
    try {
      const client = createPublicClient({ chain, transport: http(rpcUrl, { timeout: 4000 }) });
      const block = await client.getBlockNumber();
      latestBlock = block.toString();
      rpcConnected = true;
    } catch {
      rpcConnected = false;
    }
  }

  return {
    network: config.blockchainNetwork,
    chainName: chain.name,
    chainId: chain.id,
    explorerUrl,
    registryAddress: config.registryAddress || null,
    writerAddress,
    configured,
    rpcConnected,
    latestBlock,
  };
}

export async function enqueueChainOutbox(params: {
  idempotencyKey: string;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
  payloadHash: string;
}) {
  const initialStatus = isChainConfigured() ? 'pending' : 'pending_config';
  await db.query(
    `INSERT INTO chain_outbox (
      idempotency_key, event_type, aggregate_type, aggregate_id,
      target_contract, payload_json, payload_hash, status, network
    ) VALUES ($1, $2, $3, $4, 'InsureLedgerRegistry', $5, $6, $7, $8)
    ON CONFLICT (idempotency_key) DO NOTHING`,
    [
      params.idempotencyKey,
      params.eventType,
      params.aggregateType,
      params.aggregateId,
      JSON.stringify(params.payload),
      params.payloadHash,
      initialStatus,
      config.blockchainNetwork,
    ]
  );
}

export async function dispatchClaimToChain(claimId: string): Promise<{
  status: 'confirmed' | 'submitted' | 'failed' | 'pending_config';
  txHash?: string;
  blockNumber?: number;
  error?: string;
}> {
  if (!isChainConfigured()) {
    await db.query(
      `UPDATE claims SET chain_status = 'pending_config', updated_at = NOW() WHERE id = $1`,
      [claimId]
    );
    return {
      status: 'pending_config',
      error: 'CHAIN_WRITER_PRIVATE_KEY or INSURELEDGER_REGISTRY_ADDRESS is not configured in .env',
    };
  }

  const claimRes = await db.query<{
    id: string;
    insurer_id: string;
    vehicle_ref: string;
    vin_commitment: string;
    incident_commitment: string;
    evidence_commitment: string;
    wallet_address: string | null;
  }>(
    `SELECT c.id, c.insurer_id, v.vehicle_ref, v.vin_commitment,
            c.incident_commitment, c.evidence_commitment, i.wallet_address
     FROM claims c
     JOIN vehicles v ON v.id = c.vehicle_id
     JOIN insurers i ON i.id = c.insurer_id
     WHERE c.id = $1`,
    [claimId]
  );

  const claim = claimRes.rows[0];
  if (!claim) throw new Error('Claim not found');

  const { chain, rpcUrl } = getChainAndRpc();
  const account = privateKeyToAccount(config.chainWriterPrivateKey as Hex);
  const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account, chain, transport: http(rpcUrl) });
  const registry = config.registryAddress as Address;

  const insurerBytes32 = bytes32FromString(claim.insurer_id);
  const vehicleRefBytes32 = bytes32FromString(claim.vehicle_ref);
  const claimBytes32 = bytes32FromString(claim.id);
  const identityCommit = (`0x${claim.vin_commitment.padEnd(64, '0').slice(0, 64)}`) as Hex;
  const incidentCommit = (claim.incident_commitment || bytes32FromString(claim.id)) as Hex;
  const evidenceCommit = (claim.evidence_commitment || bytes32FromString('no-evidence')) as Hex;

  try {
    // 1. Ensure insurer is active on-chain
    const active = await publicClient.readContract({
      address: registry,
      abi: REGISTRY_MINIMAL_ABI,
      functionName: 'isInsurerActive',
      args: [insurerBytes32],
    });
    if (!active) {
      const insTx = await walletClient.writeContract({
        address: registry,
        abi: REGISTRY_MINIMAL_ABI,
        functionName: 'registerInsurer',
        args: [
          insurerBytes32,
          (claim.wallet_address as Address) || account.address,
          true,
        ],
      });
      await publicClient.waitForTransactionReceipt({ hash: insTx });
    }

    // 2. Register vehicle reference if not yet registered (ignore if already registered)
    try {
      const vehTx = await walletClient.writeContract({
        address: registry,
        abi: REGISTRY_MINIMAL_ABI,
        functionName: 'registerVehicleReference',
        args: [vehicleRefBytes32, insurerBytes32, identityCommit],
      });
      await publicClient.waitForTransactionReceipt({ hash: vehTx });
    } catch {
      // Already registered on-chain
    }

    // 3. Register claim commitment
    await db.query(`UPDATE claims SET chain_status = 'pending', updated_at = NOW() WHERE id = $1`, [
      claimId,
    ]);

    const txHash = await walletClient.writeContract({
      address: registry,
      abi: REGISTRY_MINIMAL_ABI,
      functionName: 'registerClaim',
      args: [claimBytes32, insurerBytes32, vehicleRefBytes32, incidentCommit, evidenceCommit],
    });

    await db.query(
      `UPDATE chain_outbox SET status = 'submitted', tx_hash = $1, attempts = attempts + 1, updated_at = NOW()
       WHERE aggregate_id = $2 AND event_type = 'ClaimRegistered'`,
      [txHash, claimId]
    );

    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    const blockNum = Number(receipt.blockNumber);

    await db.query(
      `UPDATE claims SET chain_status = 'confirmed', chain_ref = $1, updated_at = NOW() WHERE id = $2`,
      [txHash, claimId]
    );
    await db.query(
      `UPDATE chain_outbox SET status = 'confirmed', block_number = $1, confirmation_state = 'finalized', updated_at = NOW()
       WHERE aggregate_id = $2 AND event_type = 'ClaimRegistered'`,
      [blockNum, claimId]
    );

    return { status: 'confirmed', txHash, blockNumber: blockNum };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db.query(`UPDATE claims SET chain_status = 'failed', updated_at = NOW() WHERE id = $1`, [
      claimId,
    ]);
    await db.query(
      `UPDATE chain_outbox SET status = 'failed', last_error = $1, attempts = attempts + 1, updated_at = NOW()
       WHERE aggregate_id = $2 AND event_type = 'ClaimRegistered'`,
      [message.slice(0, 500), claimId]
    );
    return { status: 'failed', error: message };
  }
}
