import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createPublicClient, createWalletClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { avalancheFuji, foundry } from 'viem/chains';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
dotenv.config({ path: path.join(rootDir, '.env') });

const artifactPath = path.join(rootDir, 'contracts', 'out', 'InsureLedgerRegistry.json');
if (!fs.existsSync(artifactPath)) {
  console.error('Missing compiled artifact. Run "npm run contracts:compile" first.');
  process.exit(1);
}

const artifact = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));
const network = process.env.BLOCKCHAIN_NETWORK || 'fuji';
const privateKey = process.env.CHAIN_WRITER_PRIVATE_KEY;

if (!privateKey || !/^0x[0-9a-fA-F]{64}$/.test(privateKey)) {
  console.error('ERROR: CHAIN_WRITER_PRIVATE_KEY is not set or invalid in .env');
  console.error('Please set a funded 0x-prefixed 64-hex-char private key in .env to deploy.');
  process.exit(1);
}

const chain = network === 'anvil' ? foundry : avalancheFuji;
const rpcUrl =
  network === 'anvil'
    ? process.env.ANVIL_RPC_URL || 'http://127.0.0.1:8545'
    : process.env.AVALANCHE_FUJI_RPC_URL || 'https://api.avax-test.network/ext/bc/C/rpc';

const account = privateKeyToAccount(privateKey);
const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
const walletClient = createWalletClient({ account, chain, transport: http(rpcUrl) });

console.log(`Deploying InsureLedgerRegistry to ${chain.name} (${rpcUrl}) from ${account.address}...`);

const hash = await walletClient.deployContract({
  abi: artifact.abi,
  bytecode: artifact.bytecode,
  args: [account.address],
});

console.log(`Deployment tx submitted: ${hash}`);
const receipt = await publicClient.waitForTransactionReceipt({ hash });
console.log(`Contract deployed at: ${receipt.contractAddress} (block ${receipt.blockNumber})`);
if (network === 'fuji') {
  console.log(`Snowtrace: https://testnet.snowtrace.io/address/${receipt.contractAddress}`);
}
console.log('\nAdd these to your .env:');
console.log(`INSURELEDGER_REGISTRY_ADDRESS=${receipt.contractAddress}`);
console.log(`NEXT_PUBLIC_REGISTRY_ADDRESS=${receipt.contractAddress}`);
