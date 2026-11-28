import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import solc from 'solc';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const contractsDir = path.resolve(__dirname, '..');
const srcPath = path.join(contractsDir, 'src', 'InsureLedgerRegistry.sol');
const outDir = path.join(contractsDir, 'out');
const sharedAbiDir = path.resolve(contractsDir, '..', 'packages', 'shared', 'src', 'abis');

const source = fs.readFileSync(srcPath, 'utf8');

const input = {
  language: 'Solidity',
  sources: {
    'InsureLedgerRegistry.sol': { content: source },
  },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    outputSelection: {
      '*': {
        '*': ['abi', 'evm.bytecode.object'],
      },
    },
  },
};

const output = JSON.parse(solc.compile(JSON.stringify(input)));

if (output.errors) {
  const fatal = output.errors.filter((e) => e.severity === 'error');
  for (const err of output.errors) {
    console[err.severity === 'error' ? 'error' : 'warn'](err.formattedMessage);
  }
  if (fatal.length > 0) process.exit(1);
}

const contract = output.contracts['InsureLedgerRegistry.sol']['InsureLedgerRegistry'];
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(sharedAbiDir, { recursive: true });

const artifact = {
  contractName: 'InsureLedgerRegistry',
  abi: contract.abi,
  bytecode: `0x${contract.evm.bytecode.object}`,
};

fs.writeFileSync(
  path.join(outDir, 'InsureLedgerRegistry.json'),
  JSON.stringify(artifact, null, 2)
);

fs.writeFileSync(
  path.join(sharedAbiDir, 'InsureLedgerRegistry.ts'),
  `export const INSURELEDGER_REGISTRY_ABI = ${JSON.stringify(contract.abi, null, 2)} as const;\n`
);

console.log('[contracts:compile] Compiled InsureLedgerRegistry.sol successfully.');
console.log(`  Artifact: ${path.join(outDir, 'InsureLedgerRegistry.json')}`);
console.log(`  Shared ABI: ${path.join(sharedAbiDir, 'InsureLedgerRegistry.ts')}`);
