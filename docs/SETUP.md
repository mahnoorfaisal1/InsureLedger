# InsureLedger — Windows 11 Setup, Avalanche Fuji Deployment & Demo Guide

## A. Software Required
- **Node.js 20+** (already installed): [https://nodejs.org/](https://nodejs.org/)
- **MetaMask or Core Wallet** (browser extension, optional for UI wallet connect & obtaining a Fuji testnet key): [https://metamask.io/](https://metamask.io/)
- *Optional*: PostgreSQL 16 (not required — InsureLedger includes an embedded PostgreSQL-compatible `PGlite` engine out of the box when `USE_PGLITE=true`).

## B. Avalanche Fuji Testnet Setup (for Live On-Chain Transactions)
1. Open MetaMask and create/select a **testnet-only** account (never use a wallet holding real funds).
2. Add **Avalanche Fuji C-Chain** (Chain ID `43113`, RPC `https://api.avax-test.network/ext/bc/C/rpc`, Symbol `AVAX`).
3. Get free test AVAX from the Avalanche Fuji Faucet: [https://core.app/tools/testnet-faucet/](https://core.app/tools/testnet-faucet/)
4. Export that test account's private key (`0x...`) and paste it into `.env`:
   ```env
   CHAIN_WRITER_PRIVATE_KEY=0xYOUR_TESTNET_PRIVATE_KEY
   ```

## C. Deploy Smart Contract to Avalanche Fuji
From `D:\GIKI\Sem3\Hackathon` in PowerShell:
```powershell
npm run contracts:compile
npm run contracts:deploy
```
Copy the printed `INSURELEDGER_REGISTRY_ADDRESS` and `NEXT_PUBLIC_REGISTRY_ADDRESS` into `.env`, then restart `npm run dev`.

## D. End-to-End Hackathon Demo Script
1. **Sign in as Meridian Mutual Officer** (`officer@meridian.example` / `DemoPass123!` via one-click button on `/login`).
2. **Demonstrate Tenant Isolation**: Notice Meridian only sees Meridian claims (`CLM-2026-MER204`, `CLM-2026-MER518`). ApexShield's private claims are hidden.
3. **Demonstrate Duplicate Damage Detection**: Open **Overlap Investigations** (`/investigations`).
   - Select `CLM-2026-MER518` (`high_priority`): Rear bumper crush 3 days after ApexShield already **paid** `$3,400` (`CLM-2026-APX309`) with `not_started` repair and identical evidence SHA-256! Record decision `same_damage` with rationale.
   - Select `CLM-2026-MER204` (`low`): Front bumper damage 4 months after ApexShield's **verified repaired** claim (`CLM-2026-APX101`). Record decision `new_damage`.
4. **Demonstrate Cross-Insurer Verification**: Open **Cross-Insurer Lookup** (`/verification`), query `VEH-3D7E11B89A`. Show permitted summary without exposing ApexShield's private narrative or VIN.
5. **Demonstrate Evidence SHA-256 Tamper Detection**: Open **Evidence & Integrity** (`/evidence`), click **Verify SHA-256** (passes), then **Simulate Tamper** (immediately detects 1-byte ciphertext modification!).
6. **Demonstrate Avalanche Fuji Attestation**: Open a claim or **Avalanche Fuji Ledger** (`/blockchain`), click **Register Commitment on Avalanche** / **Dispatch**, and open the live Snowtrace link.
