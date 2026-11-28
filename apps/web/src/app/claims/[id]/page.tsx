'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Blocks,
  ExternalLink,
  ShieldCheck,
  Upload,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
} from 'lucide-react';
import { apiFetch, formatDateTime, formatMoney } from '@/lib/api';
import { StatusBadge } from '@/components/StatusBadge';
import { useAuth } from '@/components/Providers';

export default function ClaimDetailPage() {
  const params = useParams<{ id: string }>();
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [chainLoading, setChainLoading] = useState(false);
  const [verifyReport, setVerifyReport] = useState<any>(null);
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [rationale, setRationale] = useState('Reviewed assessment and overlap screening.');

  const load = async () => {
    try {
      const res = await apiFetch(`/api/claims/${params.id}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Access denied or claim not found');
    }
  };

  useEffect(() => {
    if (params.id) load();
  }, [params.id]);

  const handleSubmitToChain = async () => {
    setChainLoading(true);
    setActionMsg('');
    setError('');
    try {
      const res = await apiFetch<{
        status: string;
        txHash?: string;
        blockNumber?: number;
        error?: string;
      }>(`/api/claims/${params.id}/submit-chain`, { method: 'POST' });
      if (res.status === 'confirmed') {
        setActionMsg(`Confirmed on Avalanche! Tx: ${res.txHash} (Block #${res.blockNumber})`);
      } else {
        setError(res.error || `Chain status: ${res.status}`);
      }
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chain submission failed');
    } finally {
      setChainLoading(false);
    }
  };

  const handleDecision = async (decision: 'approved' | 'rejected' | 'returned_for_information') => {
    setError('');
    setActionMsg('');
    try {
      await apiFetch(`/api/claims/${params.id}/decision`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          reasonCode: decision.toUpperCase(),
          rationale,
          approvedAmountMinor: Number(data.claim.requested_amount_minor),
          currency: data.claim.currency,
        }),
      });
      setActionMsg(`Claim marked as ${decision}.`);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decision failed');
    }
  };

  const handleUploadEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setError('');
    const formData = new FormData();
    formData.append('file', file);
    formData.append('ownerType', 'claim');
    formData.append('ownerId', params.id);
    formData.append('caption', caption || file.name);
    try {
      await apiFetch('/api/evidence/upload', { method: 'POST', body: formData });
      setFile(null);
      setCaption('');
      setActionMsg('Evidence encrypted with AES-256-GCM and SHA-256 digest recorded.');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    }
  };

  const handleVerifyEvidence = async (evId: string) => {
    const res = await apiFetch<{ report: any }>(`/api/evidence/${evId}/verify`, { method: 'POST' });
    setVerifyReport(res.report);
  };

  const handleSimulateTamper = async (evId: string) => {
    await apiFetch(`/api/evidence/${evId}/simulate-tamper`, { method: 'POST' });
    await handleVerifyEvidence(evId);
  };

  if (error && !data) {
    return (
      <div className="max-w-3xl mx-auto p-6 bg-white rounded-xl border border-rose-200 space-y-3">
        <div className="text-sm font-semibold text-rose-700">Access Restricted</div>
        <p className="text-xs text-slate-600">{error}</p>
        <Link href="/claims" className="text-xs font-medium text-teal-700 hover:underline">
          ← Back to Claims
        </Link>
      </div>
    );
  }

  if (!data) return <div className="p-6 text-xs text-slate-500">Loading claim...</div>;

  const { claim, damageItems, evidence, compensation, repair, overlapCases } = data;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/claims" className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50">
            <ArrowLeft className="w-4 h-4 text-slate-600" />
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-semibold text-slate-900 font-mono">
                {claim.local_claim_ref}
              </h1>
              <StatusBadge value={claim.status} />
              <StatusBadge value={claim.chain_status} />
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {claim.insurer_name} · Vehicle <span className="font-mono">{claim.vehicle_ref}</span> (
              {claim.model_year} {claim.make} {claim.model})
            </p>
          </div>
        </div>

        <button
          onClick={handleSubmitToChain}
          disabled={chainLoading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
        >
          <Blocks className="w-4 h-4 text-teal-400" />
          {chainLoading ? 'Submitting to Avalanche...' : 'Register Commitment on Avalanche'}
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}
      {actionMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {actionMsg}
        </div>
      )}

      {/* Blockchain Attestation Card */}
      <div className="bg-slate-950 text-slate-100 rounded-xl p-5 border border-slate-800">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck className="w-4 h-4 text-teal-400" />
            Avalanche Consortium Attestation
          </div>
          <StatusBadge value={claim.chain_status} />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <div className="text-slate-400 mb-0.5">Incident Commitment (Keccak-256)</div>
            <div className="font-mono text-[11px] break-all text-slate-200">
              {claim.incident_commitment || '—'}
            </div>
          </div>
          <div>
            <div className="text-slate-400 mb-0.5">Transaction Hash</div>
            {claim.chain_ref ? (
              <a
                href={`https://testnet.snowtrace.io/tx/${claim.chain_ref}`}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-[11px] text-teal-400 hover:underline inline-flex items-center gap-1 break-all"
              >
                {claim.chain_ref} <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            ) : (
              <div className="text-slate-400">Not yet confirmed on-chain</div>
            )}
          </div>
          <div>
            <div className="text-slate-400 mb-0.5">Privacy Guarantee</div>
            <div className="text-slate-300">
              Only opaque <span className="font-mono">vehicle_ref</span> & commitments are written on-chain. VIN & narrative stay private.
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 cols: Incident, Damages, Evidence */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Incident & Restricted Narrative</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <div className="text-slate-500">Occurred At</div>
                <div className="font-medium">{formatDateTime(claim.occurred_at)}</div>
              </div>
              <div>
                <div className="text-slate-500">Location Band</div>
                <div className="font-medium">{claim.location_band}</div>
              </div>
              <div>
                <div className="text-slate-500">Private Incident Ref</div>
                <div className="font-mono font-medium">{claim.private_incident_ref}</div>
              </div>
              <div>
                <div className="text-slate-500">Requested Amount</div>
                <div className="font-semibold text-slate-900">
                  {formatMoney(claim.requested_amount_minor, claim.currency)}
                </div>
              </div>
            </div>
            <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-lg border border-slate-100">
              {claim.narrative}
            </p>
          </div>

          {/* Damage Items */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Affected Vehicle Components</h2>
            <div className="divide-y divide-slate-100">
              {damageItems.map((d: any) => (
                <div key={d.id} className="py-3 flex items-start justify-between gap-4 text-xs">
                  <div>
                    <div className="font-mono font-semibold text-slate-900">
                      {d.component_code} · {d.side} ({d.damage_type})
                    </div>
                    <div className="text-slate-600 mt-0.5">{d.description}</div>
                  </div>
                  <StatusBadge value={d.severity} />
                </div>
              ))}
            </div>
          </div>

          {/* Evidence & SHA-256 Integrity */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Encrypted Evidence & SHA-256 Integrity
              </h2>
            </div>

            <form onSubmit={handleUploadEvidence} className="flex flex-wrap gap-2 items-center bg-slate-50 p-3 rounded-lg border border-slate-200">
              <input
                type="file"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="text-xs"
              />
              <input
                type="text"
                placeholder="Caption"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                className="px-2.5 py-1.5 rounded border border-slate-300 text-xs flex-1 min-w-[140px]"
              />
              <button
                type="submit"
                disabled={!file}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-teal-600 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" /> Encrypt & Store
              </button>
            </form>

            {verifyReport && (
              <div
                className={`p-3 rounded-lg border text-xs ${
                  verifyReport.intact
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                <div className="font-semibold flex items-center gap-1.5 mb-1">
                  {verifyReport.intact ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-600" />
                  )}
                  {verifyReport.reason}
                </div>
                <div className="font-mono text-[11px] break-all">
                  Stored SHA-256: {verifyReport.storedCiphertextSha256}
                </div>
                <div className="font-mono text-[11px] break-all">
                  Actual SHA-256: {verifyReport.actualCiphertextSha256}
                </div>
              </div>
            )}

            <div className="divide-y divide-slate-100">
              {evidence.map((ev: any) => (
                <div key={ev.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-slate-900">{ev.caption || ev.storage_cid}</div>
                    <div className="font-mono text-[11px] text-slate-500 truncate">
                      CID: {ev.storage_cid} · SHA-256: {ev.plaintext_sha256.slice(0, 20)}...
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleVerifyEvidence(ev.id)}
                      className="px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-50 font-medium cursor-pointer"
                    >
                      Verify SHA-256
                    </button>
                    <button
                      onClick={() => handleSimulateTamper(ev.id)}
                      className="px-2.5 py-1 rounded border border-rose-200 text-rose-700 hover:bg-rose-50 font-medium cursor-pointer"
                    >
                      Simulate Tamper
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Col: Overlaps, Compensation, Decision */}
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Duplicate Screening</h2>
            {overlapCases.length === 0 ? (
              <p className="text-xs text-slate-500">No overlapping consortium claims detected.</p>
            ) : (
              <div className="space-y-2.5">
                {overlapCases.map((oc: any) => (
                  <div key={oc.id} className="p-3 rounded-lg bg-amber-50/70 border border-amber-200 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">
                        Match: {oc.candidate_claim_ref}
                      </span>
                      <StatusBadge value={oc.priority} />
                    </div>
                    <div className="text-slate-600">
                      {oc.candidate_insurer_name} · Score: <strong>{oc.score}/100</strong>
                    </div>
                    <Link
                      href="/investigations"
                      className="inline-block text-teal-700 font-medium hover:underline mt-1"
                    >
                      Open Side-by-Side Investigation →
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 text-xs">
            <h2 className="text-sm font-semibold text-slate-900">Compensation & Repair</h2>
            <div className="flex justify-between">
              <span className="text-slate-500">Decision Status</span>
              <StatusBadge value={compensation?.decision_status || 'pending'} />
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Approved Amount</span>
              <span className="font-medium">
                {formatMoney(compensation?.approved_amount_minor, claim.currency)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Payment Status</span>
              <StatusBadge value={compensation?.payment_status || 'unpaid'} />
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Repair Status</span>
              <StatusBadge value={repair?.status || 'not_started'} />
            </div>
          </div>

          {(user?.activeRole === 'approver' || user?.activeRole === 'insurer_admin') &&
            claim.status === 'under_review' && (
              <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 text-xs">
                <h2 className="text-sm font-semibold text-slate-900">Approver Adjudication</h2>
                <textarea
                  rows={2}
                  value={rationale}
                  onChange={(e) => setRationale(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => handleDecision('approved')}
                    className="py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium cursor-pointer"
                  >
                    Approve
                  </button>
                  <button
                    onClick={() => handleDecision('rejected')}
                    className="py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-medium cursor-pointer"
                  >
                    Reject
                  </button>
                </div>
              </div>
            )}
        </div>
      </div>
    </div>
  );
}
