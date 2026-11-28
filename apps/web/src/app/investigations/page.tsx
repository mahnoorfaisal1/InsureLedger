'use client';

import React, { useEffect, useState } from 'react';
import { OVERLAP_OUTCOMES } from '@insureledger/shared';
import { AlertTriangle, CheckCircle2, Scale } from 'lucide-react';
import { apiFetch, formatDateTime, formatMoney } from '@/lib/api';
import { StatusBadge } from '@/components/StatusBadge';

export default function InvestigationsPage() {
  const [cases, setCases] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<string>('same_damage');
  const [rationale, setRationale] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = async () => {
    try {
      const res = await apiFetch<{ investigations: any[] }>('/api/verification/investigations');
      setCases(res.investigations);
      if (res.investigations.length > 0 && !selectedId) {
        setSelectedId(res.investigations[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load investigations');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const selected = cases.find((c) => c.id === selectedId) ?? cases[0];

  const handleResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setError('');
    setSuccess('');
    try {
      await apiFetch(`/api/verification/investigations/${selected.id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ outcome, rationale }),
      });
      setSuccess(`Investigation resolved as '${outcome.replace(/_/g, ' ')}'.`);
      setRationale('');
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record decision');
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">
          Duplicate Damage Screening & Investigation Workspace
        </h1>
        <p className="text-sm text-slate-500">
          Explainable multi-signal comparison. Same component does not automatically mean fraud — human investigators decide.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}
      {success && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {success}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Case List */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 text-xs font-semibold text-slate-700">
            Flagged Overlap Cases ({cases.length})
          </div>
          <div className="divide-y divide-slate-100">
            {cases.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 text-center">
                No overlap cases for your active insurer. Switch to Meridian Mutual to inspect seeded overlap cases!
              </div>
            ) : (
              cases.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer ${
                    selected?.id === c.id ? 'bg-teal-50/60 border-l-4 border-l-teal-600' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono text-xs font-semibold text-slate-900">
                      {c.new_claim_ref}
                    </span>
                    <StatusBadge value={c.priority} />
                  </div>
                  <div className="text-xs text-slate-600">
                    vs {c.candidate_claim_ref} ({c.candidate_insurer_name})
                  </div>
                  <div className="flex items-center justify-between mt-2 text-[11px] text-slate-500">
                    <span>Score: {c.score}/100</span>
                    <StatusBadge value={c.outcome || c.investigation_status} />
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Right Side-by-Side Comparison + Signals + Decision */}
        {selected && (
          <div className="lg:col-span-2 space-y-6">
            {/* Side-by-Side Comparison */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Scale className="w-4 h-4 text-teal-600" />
                  Side-by-Side Claim Comparison · Vehicle{' '}
                  <span className="font-mono">{selected.vehicle_ref}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Screening Score: {selected.score}/100
                  </span>
                  <StatusBadge value={selected.priority} />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-teal-700">
                    Current Claim ({selected.new_insurer_name})
                  </div>
                  <div className="font-mono font-semibold text-sm text-slate-900">
                    {selected.new_claim_ref}
                  </div>
                  <div>
                    <span className="text-slate-500">Incident Date:</span>{' '}
                    {formatDateTime(selected.new_occurred_at)}
                  </div>
                  <div>
                    <span className="text-slate-500">Location Band:</span> {selected.new_location_band}
                  </div>
                  <div>
                    <span className="text-slate-500">Component:</span>{' '}
                    <span className="font-mono">{selected.new_component_code || '—'}</span> ({selected.new_side}, {selected.new_damage_type})
                  </div>
                  <div>
                    <span className="text-slate-500">Requested:</span>{' '}
                    {formatMoney(selected.new_requested_amount_minor)}
                  </div>
                </div>

                <div className="p-4 rounded-lg bg-amber-50/40 border border-amber-200 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
                    Prior Consortium Claim ({selected.candidate_insurer_name})
                  </div>
                  <div className="font-mono font-semibold text-sm text-slate-900">
                    {selected.candidate_claim_ref}
                  </div>
                  <div>
                    <span className="text-slate-500">Incident Date:</span>{' '}
                    {formatDateTime(selected.candidate_occurred_at)}
                  </div>
                  <div>
                    <span className="text-slate-500">Location Band:</span>{' '}
                    {selected.candidate_location_band}
                  </div>
                  <div>
                    <span className="text-slate-500">Component:</span>{' '}
                    <span className="font-mono">{selected.candidate_component_code || '—'}</span> ({selected.candidate_side}, {selected.candidate_damage_type})
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">Prior Payment:</span>
                    <StatusBadge value={selected.candidate_payment_status || 'unpaid'} />
                    <span className="text-slate-500">Repair:</span>
                    <StatusBadge value={selected.candidate_repair_status || 'not_started'} />
                  </div>
                </div>
              </div>
            </div>

            {/* Explainable Signal Breakdown */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Explainable Screening Signals
              </h3>
              <div className="space-y-3">
                {(Array.isArray(selected.signals_json) ? selected.signals_json : []).map(
                  (sig: any, idx: number) => (
                    <div key={idx} className="p-3 rounded-lg border border-slate-100 bg-slate-50/60 text-xs">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-semibold text-slate-800">{sig.signalName}</span>
                        <span
                          className={`font-mono font-semibold ${
                            sig.score < 0
                              ? 'text-emerald-700'
                              : sig.score > 10
                                ? 'text-amber-700'
                                : 'text-slate-600'
                          }`}
                        >
                          {sig.score > 0 ? `+${sig.score}` : sig.score} / {sig.maxScore}
                        </span>
                      </div>
                      <p className="text-slate-600">{sig.explanation}</p>
                    </div>
                  )
                )}
              </div>
            </div>

            {/* Human Decision Form */}
            <form
              onSubmit={handleResolve}
              className="bg-white rounded-xl border border-slate-200 p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  Investigator Decision & Rationale
                </h3>
                {selected.outcome && <StatusBadge value={selected.outcome} />}
              </div>

              {selected.resolved_at && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                  <div className="font-semibold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    Resolved by {selected.resolved_by_name} on {formatDateTime(selected.resolved_at)}
                  </div>
                  <p className="mt-1">{selected.rationale}</p>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Outcome Classification</label>
                  <select
                    value={outcome}
                    onChange={(e) => setOutcome(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  >
                    {OVERLAP_OUTCOMES.map((o) => (
                      <option key={o} value={o}>
                        {o.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="text-xs">
                <label className="block font-medium text-slate-700 mb-1">
                  Written Investigation Rationale (Required)
                </label>
                <textarea
                  rows={3}
                  value={rationale}
                  onChange={(e) => setRationale(e.target.value)}
                  placeholder="Document why this is same damage, legitimate new damage, or mixed..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                  required
                  minLength={10}
                />
              </div>

              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer"
              >
                Record Investigator Decision
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
