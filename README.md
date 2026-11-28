# InsureLedger

**Blockchain-Powered Multi-Insurer Vehicle Insurance Claim Verification & Duplicate Damage Detection Platform**

InsureLedger enables independent insurance companies to detect duplicate vehicle damage claims across organizational boundaries **without exposing private customer data, VINs, or claim narratives** to competing insurers or a public blockchain.

## Key Capabilities
- **3 Isolated Consortium Insurers**: ApexShield Insurance, Meridian Mutual, and Crestline Casualty with strict tenant isolation.
- **Privacy-Preserving Vehicle Resolution**: Keyed HMAC-SHA256 VIN commitments resolve to opaque consortium `vehicle_ref` IDs; real VINs are AES-256-GCM encrypted off-chain.
- **Explainable Duplicate Damage Detection**: Multi-signal screening engine comparing vehicle ref, component geometry, incident chronology, prior repair status, prior payment status, and evidence SHA-256 digests.
- **Human Investigation Dashboard**: Side-by-side claim comparison with mandatory written rationale (`same_damage`, `new_damage`, `mixed_partial`, `insufficient_evidence`, `record_correction`).
- **Encrypted Evidence & SHA-256 Integrity**: AES-256-GCM encrypted local storage adapter with live SHA-256 verification and tamper detection.
- **Avalanche Fuji Smart Contract (`InsureLedgerRegistry.sol`)**: Real Solidity contract + Viem integration for on-chain consortium membership, vehicle reference, claim, and damage commitments with Snowtrace explorer links.

## Quick Start (Windows 11 / PowerShell)

1. Copy `.env.example` to `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Install dependencies:
   ```powershell
   npm install
   ```
3. Compile the Solidity smart contract:
   ```powershell
   npm run contracts:compile
   ```
4. Build shared types, run migrations, and seed synthetic demo data:
   ```powershell
   npm run build -w packages/shared
   npm run db:migrate
   npm run db:seed
   ```
5. Start API + Web UI:
   ```powershell
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) and use the one-click demo personas on `/login`.

See [docs/SETUP.md](docs/SETUP.md) for Avalanche Fuji deployment and the complete hackathon demo script.
