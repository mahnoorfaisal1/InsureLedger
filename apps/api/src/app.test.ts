import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { runMigrations } from './db/migrate.js';
import { seedDatabase } from './db/seed.js';
import { resetTestDatabase, db } from './db/client.js';

const app = createApp();

let apexToken = '';
let meridianOfficerToken = '';
let meridianApproverToken = '';
let apexClaimId = '';
let meridianOverlapClaimId = '';
let meridianLegitClaimId = '';

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  await resetTestDatabase();
  await runMigrations();
  await seedDatabase();

  const apexLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'officer@apexshield.example', password: 'DemoPass123!' });
  apexToken = apexLogin.body.token;

  const merLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'officer@meridian.example', password: 'DemoPass123!' });
  meridianOfficerToken = merLogin.body.token;

  const merAppLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'approver@meridian.example', password: 'DemoPass123!' });
  meridianApproverToken = merAppLogin.body.token;

  const apexClaims = await request(app)
    .get('/api/claims')
    .set('Authorization', `Bearer ${apexToken}`);
  apexClaimId = apexClaims.body.claims[0].id;

  const merClaims = await request(app)
    .get('/api/claims')
    .set('Authorization', `Bearer ${meridianOfficerToken}`);
  const dup = merClaims.body.claims.find((c: any) => c.local_claim_ref === 'CLM-2026-MER518');
  const legit = merClaims.body.claims.find((c: any) => c.local_claim_ref === 'CLM-2026-MER204');
  meridianOverlapClaimId = dup.id;
  meridianLegitClaimId = legit.id;
});

afterAll(async () => {
  await resetTestDatabase();
});

describe('InsureLedger API Integration Tests', () => {
  it('enforces cross-tenant isolation on private claim details', async () => {
    const res = await request(app)
      .get(`/api/claims/${apexClaimId}`)
      .set('Authorization', `Bearer ${meridianOfficerToken}`);
    expect(res.status).toBe(403);
  });

  it('flags prior paid duplicate claim as high_priority while keeping repaired repeat damage low', async () => {
    const res = await request(app)
      .get('/api/verification/investigations')
      .set('Authorization', `Bearer ${meridianOfficerToken}`);
    expect(res.status).toBe(200);
    const high = res.body.investigations.find(
      (i: any) => i.new_claim_id === meridianOverlapClaimId
    );
    const low = res.body.investigations.find(
      (i: any) => i.new_claim_id === meridianLegitClaimId
    );
    expect(high).toBeDefined();
    expect(high.priority).toBe('high_priority');
    expect(high.score).toBeGreaterThanOrEqual(65);

    expect(low).toBeDefined();
    expect(low.priority).toBe('low');
  });

  it('records investigator resolution with mandatory rationale', async () => {
    const invRes = await request(app)
      .get('/api/verification/investigations')
      .set('Authorization', `Bearer ${meridianOfficerToken}`);
    const target = invRes.body.investigations.find(
      (i: any) => i.new_claim_id === meridianLegitClaimId
    );

    const resolveRes = await request(app)
      .post(`/api/verification/investigations/${target.id}/resolve`)
      .set('Authorization', `Bearer ${meridianOfficerToken}`)
      .send({
        outcome: 'new_damage',
        rationale: 'Prior front bumper damage was verified repaired 4 months earlier; new debris impact.',
      });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.investigation.outcome).toBe('new_damage');
  });

  it('enforces separation of duties on claim approval', async () => {
    // Officer who submitted cannot approve
    const officerAttempt = await request(app)
      .post(`/api/claims/${meridianLegitClaimId}/decision`)
      .set('Authorization', `Bearer ${meridianOfficerToken}`)
      .send({
        decision: 'approved',
        reasonCode: 'TEST',
        rationale: 'Attempting self-approval',
      });
    expect(officerAttempt.status).toBe(403);

    // Distinct approver CAN approve
    const approverAttempt = await request(app)
      .post(`/api/claims/${meridianLegitClaimId}/decision`)
      .set('Authorization', `Bearer ${meridianApproverToken}`)
      .send({
        decision: 'approved',
        reasonCode: 'VERIFIED_NEW_LOSS',
        rationale: 'Verified new damage distinct from prior repaired claim.',
        approvedAmountMinor: 250000,
      });
    expect(approverAttempt.status).toBe(200);
    expect(approverAttempt.body.status).toBe('approved');
  });

  it('returns permitted cross-insurer verification summary without leaking private narrative', async () => {
    const res = await request(app)
      .post('/api/verification/cross-insurer')
      .set('Authorization', `Bearer ${meridianOfficerToken}`)
      .send({
        vehicleRef: 'VEH-3D7E11B89A',
        purpose: 'Pre-adjudication check',
      });
    expect(res.status).toBe(200);
    expect(res.body.disclosureStatus).toBe('investigation_required');
    expect(res.body.records.length).toBeGreaterThanOrEqual(2);
    for (const r of res.body.records) {
      expect(r.narrative).toBeUndefined();
      expect(r.private_incident_ref).toBeUndefined();
    }
  });

  it('verifies encrypted evidence SHA-256 integrity and detects tampering', async () => {
    const evList = await db.query<{ id: string }>(
      'SELECT id FROM evidence_objects WHERE owner_id = $1',
      [meridianOverlapClaimId]
    );
    const evId = evList.rows[0].id;

    const okRes = await request(app)
      .post(`/api/evidence/${evId}/verify`)
      .set('Authorization', `Bearer ${meridianOfficerToken}`);
    expect(okRes.status).toBe(200);
    expect(okRes.body.report.intact).toBe(true);
    expect(okRes.body.report.tampered).toBe(false);

    await request(app)
      .post(`/api/evidence/${evId}/simulate-tamper`)
      .set('Authorization', `Bearer ${meridianOfficerToken}`);

    const tamperedRes = await request(app)
      .post(`/api/evidence/${evId}/verify`)
      .set('Authorization', `Bearer ${meridianOfficerToken}`);
    expect(tamperedRes.status).toBe(200);
    expect(tamperedRes.body.report.intact).toBe(false);
    expect(tamperedRes.body.report.tampered).toBe(true);
  });
});
