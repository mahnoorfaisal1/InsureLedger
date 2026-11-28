'use client';

import React, { useEffect, useState } from 'react';
import { Lock, CheckCircle2, AlertTriangle } from 'lucide-react';
import { apiFetch } from '@/lib/api';

export default function EvidencePage() {
  const [claims, setClaims] = useState<Array<{ id: string; local_claim_ref: string }>>([]);
  const [selectedClaimId, setSelectedClaimId] = useState('');
  const [evidence, setEvidence] = useState<any[]>([]);
  const [report, setReport] = useState<any>(null);

  useEffect(() => {
    apiFetch<{ claims: Array<{ id: string; local_claim_ref: string }> }>('/api/claims').then((res) => {
      setClaims(res.claims);
      if (res.claims.length > 0) setSelectedClaimId(res.claims[0].id);
    });
  }, []);

  useEffect(() => {
    if (!selectedClaimId) return;
    setReport(null);
    apiFetch<{ evidence: any[] }>(`/api/evidence/claim/${selectedClaimId}`)
      .then((res) => setEvidence(res.evidence))
      .catch(() => setEvidence([]));
  }, [selectedClaimId]);

  const verify = async (id: string) => {
    const res = await apiFetch<{ report: any }>(`/api/evidence/${id}/verify`, { method: 'POST' });
    setReport(res.report);
  };

  const tamper = async (id: string) => {
    await apiFetch(`/api/evidence/${id}/simulate-tamper`, { method: 'POST' });
    await verify(id);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Evidence Vault & Integrity Verification</h1>
        <p className="text-sm text-slate-500">
          All evidence is encrypted with AES-256-GCM before storage. Verify SHA-256 digests or simulate tampering to test detection.
        </p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex items-center gap-3">
          <label className="text-xs font-medium text-slate-700">Select Tenant Claim:</label>
          <select
            value={selectedClaimId}
            onChange={(e) => setSelectedClaimId(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
          >
            {claims.map((c) => (
              <option key={c.id} value={c.id}>
                {c.local_claim_ref}
              </option>
            ))}
          </select>
        </div>

        {report && (
          <div
            className={`p-4 rounded-lg border text-xs ${
              report.intact
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <div className="font-semibold flex items-center gap-2 mb-1">
              {report.intact ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600" />
              )}
              {report.reason}
            </div>
            <div className="font-mono text-[11px] break-all">
              Stored Ciphertext SHA-256: {report.storedCiphertextSha256}
            </div>
            <div className="font-mono text-[11px] break-all">
              Actual Ciphertext SHA-256: {report.actualCiphertextSha256}
            </div>
          </div>
        )}

        {evidence.length === 0 ? (
          <div className="text-xs text-slate-500 py-6 text-center">
            No evidence objects attached to this claim yet. Upload evidence from the Claim Detail page.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {evidence.map((ev) => (
              <div key={ev.id} className="py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div>
                  <div className="font-medium text-slate-900 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-teal-600" />
                    {ev.caption || ev.storage_cid}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                    Adapter: {ev.storage_adapter} · CID: {ev.storage_cid}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500">
                    Plaintext SHA-256: {ev.plaintext_sha256}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => verify(ev.id)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 font-medium cursor-pointer"
                  >
                    Verify SHA-256
                  </button>
                  <button
                    onClick={() => tamper(ev.id)}
                    className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-medium cursor-pointer"
                  >
                    Simulate Tamper
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
