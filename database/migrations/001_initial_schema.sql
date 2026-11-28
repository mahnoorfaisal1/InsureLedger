-- InsureLedger PostgreSQL Schema
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS insurers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  legal_name TEXT NOT NULL,
  display_name TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'suspended', 'revoked')) DEFAULT 'pending',
  wallet_address TEXT,
  chain_insurer_id TEXT,
  status_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'suspended', 'disabled')) DEFAULT 'active',
  organization_name TEXT,
  assessor_credential_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS insurer_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  insurer_id UUID NOT NULL REFERENCES insurers(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('active', 'suspended', 'revoked')) DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, insurer_id)
);

CREATE TABLE IF NOT EXISTS role_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  insurer_id UUID REFERENCES insurers(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('platform_admin', 'insurer_admin', 'claims_officer', 'approver', 'vehicle_owner', 'assessor')),
  granted_by_user_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, insurer_id, role)
);

CREATE TABLE IF NOT EXISTS vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_ref TEXT NOT NULL UNIQUE,
  vin_commitment TEXT NOT NULL UNIQUE,
  make TEXT NOT NULL,
  model TEXT NOT NULL,
  model_year INTEGER NOT NULL,
  color TEXT NOT NULL,
  verification_state TEXT NOT NULL CHECK (verification_state IN ('pending', 'verified', 'rejected')) DEFAULT 'verified',
  chain_ref TEXT,
  created_by_user_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vehicle_identity_mappings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL UNIQUE REFERENCES vehicles(id) ON DELETE CASCADE,
  encrypted_identity_payload TEXT NOT NULL,
  identity_iv TEXT NOT NULL,
  identity_auth_tag TEXT NOT NULL,
  key_version INTEGER NOT NULL DEFAULT 1,
  verification_method TEXT NOT NULL,
  verified_by_user_id UUID REFERENCES users(id),
  last_accessed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS owner_vehicle_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  verification_state TEXT NOT NULL CHECK (verification_state IN ('pending', 'verified', 'revoked')) DEFAULT 'verified',
  valid_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  valid_to TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, vehicle_id)
);

CREATE TABLE IF NOT EXISTS incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
  reporting_insurer_id UUID NOT NULL REFERENCES insurers(id) ON DELETE RESTRICT,
  occurred_at TIMESTAMPTZ NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  date_confidence TEXT NOT NULL CHECK (date_confidence IN ('exact', 'approximate_day', 'approximate_week')) DEFAULT 'exact',
  location_band TEXT NOT NULL,
  private_incident_ref TEXT NOT NULL,
  normalized_incident_fingerprint TEXT NOT NULL,
  narrative TEXT NOT NULL,
  reported_by_user_id UUID NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('open', 'verified', 'disputed', 'closed')) DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (reporting_insurer_id, private_incident_ref)
);

CREATE TABLE IF NOT EXISTS claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  insurer_id UUID NOT NULL REFERENCES insurers(id) ON DELETE RESTRICT,
  vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
  incident_id UUID NOT NULL REFERENCES incidents(id) ON DELETE RESTRICT,
  local_claim_ref TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN (
    'draft', 'submitted', 'screening', 'assessment_pending', 'under_review',
    'approved', 'rejected', 'returned_for_information', 'payment_pending',
    'paid', 'repair_in_progress', 'repaired', 'closed'
  )) DEFAULT 'draft',
  submitted_by_user_id UUID NOT NULL REFERENCES users(id),
  assigned_assessor_user_id UUID REFERENCES users(id),
  requested_amount_minor BIGINT NOT NULL CHECK (requested_amount_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  chain_ref TEXT,
  incident_commitment TEXT,
  evidence_commitment TEXT,
  chain_status TEXT NOT NULL CHECK (chain_status IN ('unsubmitted', 'pending', 'confirmed', 'failed', 'pending_config')) DEFAULT 'unsubmitted',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (insurer_id, local_claim_ref)
);

CREATE TABLE IF NOT EXISTS damage_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  component_code TEXT NOT NULL,
  side TEXT NOT NULL,
  location_detail TEXT NOT NULL,
  damage_type TEXT NOT NULL,
  severity TEXT NOT NULL,
  description TEXT NOT NULL,
  estimated_cost_minor BIGINT DEFAULT 0,
  assessor_confidence INTEGER CHECK (assessor_confidence BETWEEN 0 AND 100),
  status TEXT NOT NULL CHECK (status IN ('reported', 'verified', 'disputed', 'pre_existing', 'repaired')) DEFAULT 'reported',
  prior_overlap_disposition TEXT,
  chain_damage_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS evidence_objects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  insurer_id UUID NOT NULL REFERENCES insurers(id) ON DELETE RESTRICT,
  owner_type TEXT NOT NULL CHECK (owner_type IN ('claim', 'assessment', 'repair')),
  owner_id UUID NOT NULL,
  storage_adapter TEXT NOT NULL,
  storage_cid TEXT NOT NULL,
  ciphertext_sha256 TEXT NOT NULL,
  plaintext_sha256 TEXT NOT NULL,
  perceptual_fingerprint TEXT,
  media_type TEXT NOT NULL,
  byte_size BIGINT NOT NULL,
  encryption_iv TEXT NOT NULL,
  encryption_auth_tag TEXT NOT NULL,
  key_version INTEGER NOT NULL DEFAULT 1,
  caption TEXT,
  uploaded_by_user_id UUID NOT NULL REFERENCES users(id),
  visibility_class TEXT NOT NULL CHECK (visibility_class IN ('insurer_private', 'assessor_shared', 'consortium_summary_only', 'disclosed_to_requester')) DEFAULT 'insurer_private',
  retention_state TEXT NOT NULL CHECK (retention_state IN ('active', 'legal_hold', 'archived')) DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  insurer_id UUID NOT NULL REFERENCES insurers(id) ON DELETE RESTRICT,
  assessor_user_id UUID NOT NULL REFERENCES users(id),
  conflict_declared BOOLEAN NOT NULL DEFAULT FALSE,
  assignment_notes TEXT,
  result TEXT CHECK (result IN ('verified_new_damage', 'prior_damage_suspected', 'mixed_damage', 'insufficient_evidence')),
  summary TEXT,
  component_findings_json JSONB,
  report_evidence_id UUID REFERENCES evidence_objects(id),
  signed_attestation_hash TEXT,
  status TEXT NOT NULL CHECK (status IN ('assigned', 'submitted')) DEFAULT 'assigned',
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  submitted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS claim_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  prior_status TEXT,
  new_status TEXT NOT NULL,
  actor_user_id UUID NOT NULL REFERENCES users(id),
  reason_code TEXT NOT NULL,
  rationale TEXT,
  chain_tx_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS compensations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  insurer_id UUID NOT NULL REFERENCES insurers(id) ON DELETE RESTRICT,
  decision_status TEXT NOT NULL CHECK (decision_status IN ('pending', 'approved', 'rejected', 'superseded')) DEFAULT 'pending',
  approved_amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (approved_amount_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  decision_maker_user_id UUID REFERENCES users(id),
  decision_rationale TEXT,
  decided_at TIMESTAMPTZ,
  payment_status TEXT NOT NULL CHECK (payment_status IN ('unpaid', 'payment_pending', 'paid', 'reversed', 'recovered')) DEFAULT 'unpaid',
  paid_amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (paid_amount_minor >= 0),
  paid_at TIMESTAMPTZ,
  external_payment_ref_tokenized TEXT,
  chain_commitment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS repair_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  insurer_id UUID NOT NULL REFERENCES insurers(id) ON DELETE RESTRICT,
  shop_name TEXT,
  assessor_user_id UUID REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('not_started', 'authorized', 'in_progress', 'completed', 'verified', 'disputed')) DEFAULT 'not_started',
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  invoice_reference TEXT,
  normalized_invoice_fingerprint TEXT,
  invoice_amount_minor BIGINT DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  notes TEXT,
  verification_status TEXT NOT NULL CHECK (verification_status IN ('unverified', 'verified', 'flagged')) DEFAULT 'unverified',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS overlap_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  new_claim_id UUID NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  new_damage_item_id UUID REFERENCES damage_items(id) ON DELETE CASCADE,
  candidate_claim_id UUID NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  candidate_damage_item_id UUID REFERENCES damage_items(id) ON DELETE CASCADE,
  insurer_id UUID NOT NULL REFERENCES insurers(id) ON DELETE RESTRICT,
  score INTEGER NOT NULL CHECK (score >= 0 AND score <= 100),
  priority TEXT NOT NULL CHECK (priority IN ('low', 'review_required', 'high_priority')),
  signals_json JSONB NOT NULL,
  engine_version TEXT NOT NULL DEFAULT 'v1.0',
  investigation_status TEXT NOT NULL CHECK (investigation_status IN ('open', 'in_review', 'resolved', 'appealed')) DEFAULT 'open',
  assigned_reviewer_user_id UUID REFERENCES users(id),
  outcome TEXT CHECK (outcome IN ('same_damage', 'new_damage', 'mixed_partial', 'insufficient_evidence', 'record_correction')),
  rationale TEXT,
  resolved_by_user_id UUID REFERENCES users(id),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS disclosure_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requesting_insurer_id UUID NOT NULL REFERENCES insurers(id) ON DELETE RESTRICT,
  source_insurer_id UUID NOT NULL REFERENCES insurers(id) ON DELETE RESTRICT,
  target_claim_id UUID NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  overlap_case_id UUID REFERENCES overlap_cases(id) ON DELETE SET NULL,
  requested_by_user_id UUID NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'denied', 'expired')) DEFAULT 'pending',
  scope_summary TEXT,
  responded_by_user_id UUID REFERENCES users(id),
  responded_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES users(id),
  actor_role TEXT,
  insurer_id UUID REFERENCES insurers(id),
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  correlation_id TEXT NOT NULL,
  reason TEXT,
  diff_json JSONB,
  source_ip TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chain_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  aggregate_type TEXT NOT NULL,
  aggregate_id UUID NOT NULL,
  target_contract TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  payload_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'submitted', 'confirmed', 'failed', 'pending_config')) DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  tx_hash TEXT,
  block_number BIGINT,
  confirmation_state TEXT,
  network TEXT,
  last_error TEXT,
  next_retry_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vehicles_ref ON vehicles(vehicle_ref);
CREATE INDEX IF NOT EXISTS idx_claims_insurer_status ON claims(insurer_id, status);
CREATE INDEX IF NOT EXISTS idx_claims_vehicle ON claims(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_incidents_vehicle_date ON incidents(vehicle_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_damage_items_claim ON damage_items(claim_id);
CREATE INDEX IF NOT EXISTS idx_damage_items_component ON damage_items(component_code);
CREATE INDEX IF NOT EXISTS idx_overlap_cases_new_claim ON overlap_cases(new_claim_id);
CREATE INDEX IF NOT EXISTS idx_outbox_status ON chain_outbox(status, next_retry_at);
CREATE INDEX IF NOT EXISTS idx_audit_target_time ON audit_events(target_type, target_id, created_at DESC);
