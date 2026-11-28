# InsureLedger Technical Architecture

**Status:** Proposal for review — no application code or dependencies have been added.  
**Workspace inspection:** The workspace was empty when this document was prepared.

## 1. System architecture

InsureLedger is a consortium network, not a single insurer's shared database. Its design separates:

1. **Sensitive operational data** in a PostgreSQL-backed API, with tenant-aware authorization and a complete application audit trail.
2. **Evidence files** encrypted before being stored and pinned to IPFS; the database stores access metadata and the chain stores integrity commitments.
3. **Consortium-verifiable events** on an Avalanche L1: insurer participation, pseudonymous references, claim and damage commitments, selected status transitions, and settlement commitments.
4. **User interfaces** for owners, insurer staff, assessors, and platform administrators.

```text
 Next.js web app
   |  HTTPS; authenticated sessions; optional wallet signing for selected actions
   v
 Express API (authorization, workflows, duplicate screening, evidence gateway)
   |                 |                        |
   v                 v                        v
 PostgreSQL       Encrypted IPFS            Avalanche L1
 (private data,   (evidence bytes)          (consortium contracts,
  workflow, audit)                          pseudonymous commitments)
                         ^
                         |
                 authorized retrieval via API
```

The API is the authoritative workflow and privacy boundary. Contracts provide shared, tamper-evident attestations; they do not hold complete claim files and do not replace application authorization. A permissioned Avalanche L1 is recommended for the production-oriented design: participating insurers operate or govern validators, and consortium rules define onboarding, upgrades, incident response, and exit. A public testnet can be used for a hackathon demo, but its transactions and metadata must be treated as public.

**Important privacy constraint:** Anything written to a broadly visible chain is observable and permanent. Hashing or pseudonymizing data does not make it secret. Never put VINs, names, policy numbers, claim narratives, photographs, invoice text, wallet-to-person mappings, or keys on-chain.

## 2. Component responsibilities

### Frontend — Next.js, React, TypeScript, Tailwind CSS, Wagmi, Viem

- Role-aware screens and navigation; enforce usability boundaries, but never treat frontend hiding as authorization.
- Owner intake, insurer claim review, overlap investigation, assessor updates, approval, repair tracking, and consortium administration.
- Submit forms and encrypted evidence through the API; display integrity-verification results and chain transaction status.
- Use Wagmi/Viem for wallet connection and typed contract reads/writes where appropriate. Wallet connection is not a substitute for application login or role checks.
- Keep secrets, authorization decisions, insurer credentials, and sensitive evidence processing out of browser storage and client bundles.

### Backend — Node.js, TypeScript, Express.js

- Authenticate users, resolve roles and tenant context, validate inputs, and enforce object-level authorization on every request.
- Orchestrate state transitions, duplicate screening, evidence upload/retrieval, chain writes, and settlement workflows.
- Use explicit policy checks for cross-insurer data disclosure; return the minimum fields needed for a review.
- Write audit events and transactional outbox records in the same PostgreSQL transaction as business changes. A worker retries chain submissions idempotently and records confirmations.
- Provide read APIs for dashboards and claim history; never expose database or IPFS credentials to the browser.
- Make chain and IPFS adapters replaceable behind typed service interfaces without introducing another framework.

### PostgreSQL

- System of record for user/organization membership, sensitive operational claim data, workflow state, access policy metadata, evidence retrieval metadata, and application audit history.
- Enforce tenant scoping in service queries and preferably with PostgreSQL row-level security as defense in depth.
- Store chain transaction hashes, contract references, and event synchronization state; do not assume a submitted transaction is final until confirmed.
- Encrypt sensitive columns and backups, restrict database roles, and apply retention policies. Use migrations and constraints to maintain referential integrity.

### Avalanche L1 / Solidity / Foundry

- Shared verification layer for authorized insurer membership and selected claim, damage, evidence, status, and settlement commitments.
- Store opaque consortium identifiers, hashes, minimal enum status values, and timestamps/block provenance only.
- Do not put document contents, personal data, raw vehicle identifiers, detailed narratives, or payment account data on-chain.
- Contracts emit events to aid verification and indexing; the API records transaction state and checks events against expected actions.

### IPFS

- Store encrypted evidence objects only. Encrypt client-side or in a trusted API upload service before pinning; IPFS nodes must not receive plaintext if avoidable.
- Use a private/controlled pinning arrangement for the demo and production. A content identifier (CID) is a locator/integrity reference, not an access control mechanism or a confidentiality guarantee.
- Store the ciphertext digest/CID and encryption metadata off-chain; put only a domain-separated digest or commitment on-chain.

## 3. Proposed project structure

```text
InsureLedger/
  apps/
    web/                         # Next.js UI, route handlers only if needed
      app/
      components/
      features/
      lib/                       # API client, Wagmi/Viem setup
    api/                         # Express application
      src/
        routes/
        middleware/              # authentication, tenant and policy checks
        services/                # claims, evidence, screening, settlement
        repositories/
        chain/                   # Viem client, ABI bindings, event sync
        storage/                 # IPFS adapter
        workers/                 # outbox and confirmation processing
        validation/
  packages/
    shared/                      # shared TypeScript schemas/types (no secrets)
  contracts/
    src/                         # Solidity contracts
    test/                         # Foundry unit/invariant tests
    script/                       # deployment and role setup
  database/
    migrations/
    seeds/                        # synthetic demo data only
  docs/
    api/                          # API contract documentation
  ARCHITECTURE.md
```

This is a suggested organization, not a commitment to create every directory in the first milestone. Keep the hackathon implementation as a single web app, API, database, and small contract suite; do not add microservices, message brokers, or additional frameworks without a demonstrated need. The outbox worker can initially run in the API process.

## 4. Database schema and relationships

Use UUID primary keys for internal records. Add `created_at`, `updated_at`, and, where useful, `created_by_user_id`. Tenant-owned business records carry `insurer_id`; all cross-insurer reads pass through an explicit authorization and disclosure policy. Use foreign keys, unique constraints, and indexes. Store money as integer minor units plus ISO currency, never floating point.

| Table | Main fields and relationships |
|---|---|
| `insurers` | `id`, legal/display name, status (`pending/active/suspended`), network address, created time. One insurer has many users, claims, and settlement participants. |
| `users` | `id`, identity-provider subject or local login identifier, display name, email, status. Do not use an email as a public identifier. |
| `insurer_memberships` | `user_id`, `insurer_id`, membership status; unique user/insurer pair. |
| `role_assignments` | `user_id`, optional `insurer_id` (null only for platform roles), role, grantor, timestamps. Supports platform admin, insurer admin, claims officer, approver, assessor, and owner roles. |
| `vehicles` | `id`, random stable `vehicle_ref` (network-wide), optional `chain_ref`, verification state, timestamps. Avoid storing a plaintext VIN here. |
| `vehicle_identity_mappings` | `vehicle_id`, encrypted normalized VIN/registration attributes, verification method, verifier, key version, access timestamps. Strictly restricted; alternatively keep the identity vault outside the core database. |
| `owner_vehicle_links` | `user_id`, `vehicle_id`, verification state, validity period. A vehicle can have multiple historical/authorized owner links. |
| `incidents` | `id`, `vehicle_id`, reporting insurer, incident time/date and confidence/time zone, private incident reference, normalized incident fingerprint, reported-by, narrative stored with restricted access, status. |
| `claims` | `id`, `insurer_id`, `vehicle_id`, optional `incident_id`, insurer-local reference, status, submitted-by, `chain_ref`, timestamps. Unique insurer/local reference; claim can have many damage items and workflow events. |
| `damage_items` | `id`, `claim_id`, controlled component code, side/region, damage type/severity, description (restricted), assessor confidence, status, prior-overlap disposition. Do not make component uniqueness global: repeated damage to a component is valid. |
| `evidence_objects` | `id`, owner record type/id, encrypted object CID, ciphertext digest, plaintext digest only if policy permits, media type, byte size, encryption/key version, uploader, visibility class, retention state. No public object URL. |
| `assessments` | `id`, `claim_id`, assessor user/org, independence/credential status, result, timestamp, report evidence reference, signed attestation metadata. |
| `claim_status_history` | `claim_id`, prior/new status, actor, reason code, timestamp, optional chain tx. Append-only. |
| `compensations` | `id`, `claim_id`, decision status, amount minor units, currency, decision-maker, decision time, paid amount/status/time, external payment reference encrypted or tokenized. Distinguish approved from actually paid. |
| `repair_records` | `id`, `claim_id`, shop/assessor, status, start/completion dates, evidence references, invoice reference, normalized invoice fingerprint, amount/currency, verification state. Restrict invoice detail. |
| `overlap_cases` | `id`, new claim/damage item, candidate prior claim/damage item, score and signal snapshot, investigation status, assigned reviewer, reasoned outcome, timestamps. One claim may produce multiple candidate cases. |
| `settlements` | `id`, initiator insurer, settlement period/reference, status, currency, total minor units, chain reference. |
| `settlement_items` | `settlement_id`, claim/compensation reference, payer and payee insurer, amount, status, chain commitment. Prevent double inclusion with a unique business key. |
| `audit_events` | actor, role/insurer context, action, target type/id, timestamp, request/correlation ID, reason, before/after hashes or redacted diff, source metadata. Append-only and access-restricted. |
| `chain_outbox` | idempotency key, event type, payload hash/reference, target contract, status, attempts, tx hash, block number, confirmation state, last error. Never persist signing keys here. |

Important indexes include vehicle reference, insurer/claim status and dates, incident date, damage component, normalized incident and invoice fingerprints, overlap-case status, outbox status, and audit target/time. Indexes must not expose sensitive fields through overly broad reporting access. Use retention/erasure rules for off-chain personal data while documenting that already-published chain commitments cannot be erased.

## 5. Smart contract architecture

Keep contracts small, explicit, and independently testable. A practical first suite:

1. **`ConsortiumRegistry`** — grant, suspend, and revoke insurer participation; record insurer contract addresses or identifiers; emit membership events. Upgrade and admin powers should be controlled by a documented consortium governance process, ideally multisig-controlled.
2. **`VehicleReferenceRegistry`** — register an opaque random `vehicleRef` and optional identity-verification attestation hash. Do not store a VIN or an unkeyed VIN hash. Linking a vehicle to an owner must not reveal the owner's identity on-chain.
3. **`ClaimRegistry`** — register an insurer-scoped claim reference, vehicle reference, incident commitment, evidence commitment, and minimal status; prevent duplicate registration of the same insurer-scoped claim ID. Do not expose detailed damage narrative.
4. **`DamageRegistry`** (or a bounded extension to `ClaimRegistry`) — record a claim-scoped damage item commitment and controlled component code where consortium policy accepts that disclosure. Treat a repeated component as an ordinary record, not a contract error.
5. **`CompensationRegistry`** — attest decision/paid status and amount commitment or amount only if disclosure policy explicitly allows it. Separate approval from payment and support correction/superseding events rather than rewriting history.
6. **`SettlementRegistry`** — register settlement batch commitments and item references; emit events to reconcile records. Actual transfer of fiat or tokenized funds is outside the hackathon scope unless separately agreed.
7. **Audit events** — emit events for important state transitions and governance actions. Events are public to L1 observers; do not include sensitive fields.

Prefer a shared access-control pattern with narrowly scoped roles (e.g., consortium admin, insurer writer, verifier), insurer status checks on each write, explicit caller-to-insurer binding, and pause/emergency controls. Avoid unrestricted owner methods. Use Solidity custom errors, events, checks-effects-interactions where relevant, and explicit versioned schemas. Contract upgrades require a security review and transparent governance; minimize upgradeability for the demo.

Contracts should accept commitments, not arbitrary sensitive data. Use domain separation in hashes—for example, a versioned prefix and record type—to prevent a digest for one purpose being misinterpreted as another. Database updates and chain writes cannot be one atomic transaction: write business state plus outbox entry atomically, submit idempotently, then reconcile confirmations. Surface pending/failed chain status to users.

## 6. User roles and permissions

Authorize on the server for every operation and record the actor and tenant context. Apply least privilege and deny by default.

| Role | Scope and principal permissions |
|---|---|
| Platform Administrator | Manage insurer onboarding/suspension, consortium configuration, platform policies, and platform-level accounts. No routine access to claim evidence or personal data. Sensitive break-glass access requires a reason and audit trail. |
| Insurance Company Administrator | Manage users and role assignments within their insurer; view organization-level configuration. Cannot grant platform roles or access another insurer's private claim files. |
| Insurance Claims Officer | Submit and update their insurer's claims; request history/overlap screening; view only approved cross-insurer disclosure summaries; open and document investigations. Cannot approve their own claim unless an explicit policy exception exists. |
| Insurance Approver | Review evidence and assessments accessible to their insurer; record approve/reject/return decisions and compensation decisions. Enforce separation of duties and reason codes. |
| Vehicle Owner | Submit a claim/intake to an insurer, provide evidence, verify vehicle relationship, and view only their own linked claim summaries and permitted history. No access to another owner's identity or insurer-private notes. |
| Independent Assessor / Repair Shop | Access only explicitly assigned cases; submit signed assessments and repair updates/evidence. Cannot decide insurer compensation or browse vehicle history generally. |

Platform-level roles and insurer roles must be separate. A person acting for multiple insurers must select an active organization context and the server must bind requests to it. Assessors should be represented as users tied to an accredited assessor organization with credential state and assignment records.

## 7. Claim submission and verification workflow

1. **Authenticate and bind context.** The owner or claims officer signs in. The API validates identity, active insurer membership/role, and permissions for the requested vehicle/claim.
2. **Verify vehicle.** Collect the minimum identity data over TLS. Verify ownership/authority through the selected process. Resolve it to a stable, random consortium `vehicle_ref`; keep the mapping to real vehicle identifiers encrypted and access-restricted. Do not expose VINs to other insurers.
3. **Create incident and claim draft.** Record the incident date/time with timezone and confidence, insurer-local incident reference, policy/claim reference, and incident facts. Require structured component codes plus narrative and severity for each damage item.
4. **Upload evidence.** Validate file type/size, malware-scan in a controlled service where available, encrypt, compute cryptographic digests, pin ciphertext to controlled IPFS, and store CID/digest/ACL metadata off-chain. Return upload status without making evidence publicly retrievable.
5. **Run overlap screening.** Find candidate prior damage, claims, repairs, and compensation for the same `vehicle_ref`; compare multiple signals and their confidence. Create review cases with provenance. The result is “no candidate found” or “potential overlap for investigation,” not a fraud conclusion.
6. **Register attestations.** Persist claim and outbox rows in one database transaction. Submit only the configured pseudonymous references/commitments to the L1. Show `pending`, `confirmed`, or `failed`; reconcile after confirmation.
7. **Assess.** Claims officer assigns an eligible independent assessor. Assessor verifies assignment, reviews authorized evidence, records per-component assessment, and attaches a signed report/attestation. Record conflicts of interest and credentials.
8. **Investigate overlaps.** A reviewer compares incident chronology, damage characteristics, imagery/evidence, repair records, and compensation state. Record findings, rationale, and whether damage is distinct, previously repaired/repaired again, unresolved, or likely duplicate. Permit escalation and appeal.
9. **Decide.** An authorized approver distinct from the submitter reviews the claim and assessment. Approve, reject, or return for information with a reason. A potential overlap alone is not grounds for automatic rejection.
10. **Compensate and repair.** Record the approved amount separately from actual payment. Track payment references safely and repair authorization, invoice, and completion. Register appropriate status commitments on-chain.
11. **Reconcile/close.** Where insurers share a liability or recovery, create a settlement batch, obtain required approvals, reconcile each item, publish a settlement commitment, and close only when both application and chain states are reconciled.
12. **Audit and notify.** Append status, access, decision, evidence, and chain actions to the audit trail; send role-appropriate notifications without including sensitive details in email or logs.

Suggested claim lifecycle: `draft -> submitted -> screening -> assessment_pending -> under_review -> approved | rejected | returned_for_information -> payment_pending -> paid -> repair_in_progress -> repaired -> closed`. Overlap investigation is a related case/workflow and may pause a decision under policy; it must not silently convert into rejection. Keep payment and repair states independent from the claim decision where real processes require it.

## 8. Duplicate damage detection

### Candidate generation

Only compare against claims belonging to the same resolved `vehicle_ref`. A candidate search includes all insurers where disclosure policy permits, plus historical incident, damage, repair, and compensation records. First compare exact or normalized incident references only within appropriate issuer/consortium namespaces; references alone are not globally unique.

### Multi-signal comparison

For each new damage item, calculate an explainable candidate score from independent signals:

- **Vehicle identity:** exact stable consortium `vehicle_ref` is a prerequisite for cross-claim comparison, not proof of duplication.
- **Incident references:** exact shared reference, verified reference mapping, and insurer namespace; account for reused or mistyped identifiers.
- **Incident chronology:** close dates/times, timezone and date uncertainty, impossible overlap, and whether the alleged prior incident is actually earlier. A new later accident is affirmative evidence for a distinct incident, not merely a mismatch.
- **Component and geometry:** same controlled component, side, location, damage type, and extent. Component equality alone is weak evidence because the same part can be damaged again.
- **Evidence similarity:** compare authorized image/evidence fingerprints or perceptual features off-chain where available, but report similarity as a signal, not a conclusion. Different angles, repairs, image compression, or copied documentation can mislead. Raw media should not be sent to a public chain or an unapproved third-party model.
- **Repair records:** whether the earlier damage was assessed, repaired, and independently verified; whether the current visible damage plausibly represents a new impact or unrepaired prior damage.
- **Compensation state:** distinguish requested, approved, paid, reversed, recovered, and disputed compensation. Previously paid damage is a stronger signal for review only when damage and incident are also plausibly the same.
- **Invoice reuse:** normalize invoice issuer/reference/date/amount and compare a keyed fingerprint; compare line items and evidence under restricted access. Identical amount alone is weak.
- **Record provenance:** assessor confidence, verification status, evidence integrity, and whether prior records were corrected or disputed.

Use a transparent weighted score or a small set of explicit rules with signal explanations and confidence. Calibrate thresholds on synthetic cases and label outputs as, for example, `low`, `review`, or `high priority`; do not present scores as probability of fraud unless statistically validated. Save the matched signals and data versions in each `overlap_case` so an investigator can reproduce the result.

### Separating repeat damage from a duplicate claim

Treat “same vehicle + same component” as insufficient. A strong prior-damage concern requires corroborating facts such as a prior claim for the same localized damage, materially similar evidence, an overlapping incident reference/date, and a prior assessment/repair/compensation record. Conversely, a distinct later incident date/reference, credible new impact pattern, new assessor findings, and different evidence support a legitimate new loss—even if the component matches. Explicitly record whether the old damage was repaired; unrepaired damage may complicate attribution but does not automatically make a later claim fraudulent.

The review UI should show a side-by-side, access-controlled timeline: incident dates and their confidence, affected components and side/location, assessor conclusions, evidence references and similarity explanation, repair state, amount approved versus paid, reversals/recoveries, and source insurer. Provide controls to mark “same damage,” “new damage,” “mixed/partly overlapping,” “insufficient evidence,” or “record correction,” with a written rationale and reviewer identity. Outcomes must feed subsequent screening. Keep false positives measurable and allow a reasoned override; never automatically reject, suspend, or label a person fraudulent based solely on a match or score.

## 9. Evidence storage and privacy

- Collect only evidence needed for claim assessment. Define permitted file formats, maximum sizes, retention periods, and access classes.
- Encrypt evidence before IPFS pinning with authenticated encryption; keep key material in a managed secret/key service in production. For the demo, use environment-injected keys and synthetic evidence only—never commit keys.
- Separate key access from CID access. Authorize every retrieval in the API, issue short-lived access, and audit reads/downloads. A CID is not a password.
- Hash the exact uploaded bytes (e.g., SHA-256) and record algorithm/version, upload time, actor, and encryption/key version. Hash the ciphertext for public integrity commitments; optionally retain a plaintext digest privately when justified. A hash proves byte integrity against a known digest, not truth, time of creation, or authorship.
- Do not publish unkeyed hashes of low-entropy identifiers or documents whose candidate content can be guessed. Use a domain-separated keyed commitment for sensitive low-entropy values, with key custody and rotation documented.
- Restrict IPFS pinning peers and gateway access. If using a public IPFS network, assume ciphertext, size, timing, and CID are observable and persistent; avoid uploading personal data in plaintext or embedding identifying metadata in filenames.
- Keep access logs and application logs free of claim contents, tokens, VINs, keys, and signed URLs. Redact error payloads.
- Define deletion, legal hold, retention, key revocation, and owner-access workflows. Unpinning is not guaranteed deletion from third-party nodes; on-chain data is immutable. Explain these limits to consortium members and owners.

## 10. Cross-insurer collaboration and settlement

The consortium agrees on a minimal disclosure profile: a participating insurer can query whether relevant claims/damage records exist for a verified vehicle reference and receive only authorized screening attributes (for example date band, component/location, adjudication/paid status, repair status, evidence-integrity status, and record source). Detailed documents, owner identity, narrative, amounts, and assessor reports remain restricted unless a lawful, audited case-specific disclosure is approved.

For a flagged candidate, the requesting insurer opens an investigation and submits a reasoned access request. The source insurer can provide a limited summary or grant time-bounded access to selected evidence through the API. Every query, disclosure, denial, and access is auditable. Consortium policy must define permitted purposes, response SLAs, correction disputes, appeals, and how an insurer exits while preserving legitimate records.

Settlements are distinct from claims and do not imply an on-chain transfer. An initiating insurer builds a batch of claim/compensation references, payer/payee, currency, and amount. Counterparties review and approve; the application checks that each item is eligible, not already settled, and reconciles currency and totals. On completion, store bank/payment references off-chain and publish a settlement commitment/status on the L1. Support partial settlement, reversal, dispute, and idempotent retry. For the hackathon, demonstrate ledger reconciliation using synthetic records, not real payment rails.

## 11. Security considerations

- **Identity and authorization:** Strong authentication, secure sessions, CSRF protection as applicable, short-lived tokens, MFA for administrators/approvers, insurer-scoped roles, object-level checks, and separation of duties. Wallet addresses do not identify a real person without a verified binding.
- **Tenant isolation:** Test cross-tenant access systematically; bind insurer context server-side; never trust a submitted `insurer_id`, `vehicle_ref`, or role claim from the browser. Restrict cross-insurer lookup and disclosure.
- **Key management:** Keep signing, encryption, and identity-mapping keys separate. Do not embed private keys in browser code, source, database rows, or logs. Use a managed signer/HSM for production; rotate and revoke through a documented procedure.
- **Smart contracts:** Apply least privilege, reentrancy-safe patterns where transfers exist, checked state transitions, replay/idempotency protection, bounded inputs, event privacy review, pause controls, multisig governance, and independent review before production deployment. Test role revocation and malicious callers.
- **API and uploads:** Validate schemas and file content, impose size/rate limits, protect against SSRF/path traversal/malware, use TLS, secure CORS, parameterized SQL, and safe error responses. Do not fetch arbitrary user-supplied URLs for evidence.
- **Cryptography:** Use standard audited primitives and authenticated encryption; version all encodings; domain-separate hashes; distinguish integrity from authenticity and authorization. Handle random identifier generation securely.
- **Auditability:** Make application audit records append-only to normal roles, protect them separately, use correlation IDs, record reason codes and before/after values without copying sensitive payloads, and monitor anomalous access.
- **Availability and consistency:** Treat IPFS and chain RPC as fallible. Use retries with backoff and idempotency, confirmation/finality tracking, outbox reconciliation, timeouts, health checks, and visible pending/error states. Do not report a chain write as successful before confirmation.
- **Privacy and governance:** Complete legal/privacy review for data-sharing purpose, lawful basis, retention, subject rights, insurer agreements, breach handling, and cross-border processing before real data. Blockchain immutability and pseudonymous linkability create residual privacy risk.
- **Abuse and model risk:** Monitor false positives and disparate impact, allow corrections and appeals, prohibit automated fraud accusations, and keep the reason for every flag understandable to a human reviewer.
- **Hackathon safety:** Use only synthetic identities, vehicles, claims, and evidence on test networks. Never place production secrets or real personal/insurance data in demo databases, logs, screenshots, public repositories, or public-chain transactions.

## 12. Development milestones

1. **Confirm consortium assumptions:** Decide whether the demo uses a local Avalanche-compatible environment/testnet, define participating-insurer governance assumptions, identify allowed cross-insurer fields, and set a synthetic-data-only rule.
2. **Domain and workflow model:** Agree controlled component codes, statuses, incident/repair/compensation semantics, role matrix, and overlap-review outcomes. Create API and database contracts before UI expansion.
3. **Foundation:** Establish Next.js and Express TypeScript apps, PostgreSQL migrations, authentication/session strategy, tenant context, shared validation types, and basic audit/outbox tables.
4. **Vehicle and claim intake:** Implement synthetic vehicle registration/identity-resolution boundary, incident and claim drafts, component-level damage, and owner/insurer views.
5. **Evidence integrity:** Implement encrypted upload, restricted IPFS pinning, digest/CID records, authorized retrieval, and audit logging.
6. **Overlap screening and investigation:** Implement candidate retrieval and explainable multi-signal review cases; build the timeline/side-by-side human decision UI and correction path.
7. **Assessment and adjudication:** Add assessor assignment, verified assessment, separation-of-duties approval, decision history, and compensation state.
8. **Contracts and reconciliation:** Implement and test minimal registry/claim/compensation/settlement contracts; add typed Viem adapter, outbox worker, confirmation tracking, and recovery tooling.
9. **Repair and settlement demo:** Add repair/invoice fingerprints, synthetic settlement batching, counterparty approval, reconciliation dashboard, and audit views.
10. **Hardening and rehearsal:** Run authorization/privacy tests, contract tests, failure simulations, deployment/access review, threat-model walk-through, and a scripted demo with both legitimate repeat-component damage and a plausible duplicate.

Hackathon MVP: insurer/owner personas, synthetic vehicle references, claim intake with evidence hashes, a transparent overlap timeline, human review outcome, and one confirmed contract attestation. Keep real payment, real identity verification, production key custody, and claims against real people out of scope until governance and security controls are ready.

## 13. Testing strategy

- **Domain/unit tests:** State-transition rules, tenant authorization policy, evidence hashing/commitment encoding, overlap signal calculations, and compensation/repair distinctions. Include same-component/new-incident cases and prior-paid/same-damage cases.
- **Database integration tests:** Migrations, constraints, transaction rollback, outbox atomicity, uniqueness/idempotency, row-level tenant isolation, and audit append behavior.
- **API tests:** Authentication, role/tenant matrix, object-level access, cross-insurer disclosure limits, validation, rate limits, upload/retrieval authorization, and error handling. Explicitly test that one insurer cannot retrieve another insurer's private evidence or notes.
- **Workflow tests:** Draft through assessment, investigation, approval/rejection/return, payment, repair, and closure; include reversals, corrections, partial completion, and concurrent updates.
- **Duplicate-screening evaluation:** Build synthetic labeled fixtures with distinct later accidents on the same component, repaired and unrepaired prior damage, multiple components, date uncertainty, copied invoices, changed evidence, and already-paid claims. Measure precision/recall at review thresholds, false-positive rate, and reviewer override rate. Do not optimize for a single accuracy score or make a reject threshold.
- **Contract tests (Foundry):** Unit and fuzz tests for authorization, insurer suspension/revocation, duplicate IDs, valid/invalid transitions, event contents, amount bounds, replay protection, and settlement double inclusion. Add invariants for access and state consistency.
- **Chain adapter tests:** Test RPC timeouts, dropped submissions, duplicate retries, reorg/finality handling, event mismatches, and eventual database reconciliation using a local test chain.
- **Evidence tests:** Verify digest changes on byte changes, encrypted-at-rest upload, CID handling, tampered ciphertext, rejected file types/oversize files, unauthorized reads, and unavailable pinning.
- **Frontend tests:** Role-based navigation and forms, accessible status/error states, pending/failed chain writes, evidence access boundaries, and overlap review explanations. Add an end-to-end demo for a legitimate new incident and a suspicious prior-paid overlap.
- **Security checks:** Dependency and static analysis available in the chosen toolchain, contract-focused analysis, secrets scanning, authorization-focused manual review, and a threat-model review before any real-data deployment.

## Decisions requiring review before implementation

- Consortium validator/governance model and whether any demo transactions may be publicly observable.
- Vehicle identity verification provider/process and how a verified vehicle resolves to one stable consortium reference without exposing the VIN.
- Exact cross-insurer disclosure fields and consent/legal basis.
- Whether any compensation amount is disclosed on-chain or only committed by hash.
- Evidence encryption/key custody, IPFS pinning topology, and retention/deletion policy.
- Hackathon authentication approach and whether wallets are required for any specific attestation.
