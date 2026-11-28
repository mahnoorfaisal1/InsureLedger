'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, ArrowUpRight, AlertCircle } from 'lucide-react';
import { VEHICLE_COMPONENT_CODES, VEHICLE_SIDES, DAMAGE_TYPES, DAMAGE_SEVERITIES } from '@insureledger/shared';
import { apiFetch, formatDateTime, formatMoney } from '@/lib/api';
import { StatusBadge } from '@/components/StatusBadge';

interface ClaimRow {
  id: string;
  local_claim_ref: string;
  status: string;
  requested_amount_minor: string;
  currency: string;
  chain_status: string;
  insurer_name: string;
  vehicle_ref: string;
  make: string;
  model: string;
  occurred_at: string;
  overlap_count?: number;
}

interface VehicleRow {
  id: string;
  vehicle_ref: string;
  make: string;
  model: string;
  model_year: number;
}

export default function ClaimsPage() {
  const [claims, setClaims] = useState<ClaimRow[]>([]);
  const [vehicles, setVehicles] = useState<VehicleRow[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Form state
  const [vehicleId, setVehicleId] = useState('');
  const [occurredAt, setOccurredAt] = useState('2026-11-26T10:30');
  const [locationBand, setLocationBand] = useState('Downtown Sector 4');
  const [privateIncidentRef, setPrivateIncidentRef] = useState(
    `INC-${Math.floor(1000 + Math.random() * 9000)}`
  );
  const [narrative, setNarrative] = useState(
    'Vehicle sustained impact damage during intersection collision.'
  );
  const [requestedDollars, setRequestedDollars] = useState('2850');
  const [componentCode, setComponentCode] = useState<string>('REAR_BUMPER');
  const [side, setSide] = useState<string>('rear');
  const [damageType, setDamageType] = useState<string>('crush');
  const [severity, setSeverity] = useState<string>('severe');
  const [locationDetail, setLocationDetail] = useState('Center bumper fascia');
  const [damageDesc, setDamageDesc] = useState('Crushed center rear bumper cover and reinforcement.');

  const load = async () => {
    try {
      const [cRes, vRes] = await Promise.all([
        apiFetch<{ claims: ClaimRow[] }>('/api/claims'),
        apiFetch<{ vehicles: VehicleRow[] }>('/api/vehicles'),
      ]);
      setClaims(cRes.claims);
      setVehicles(vRes.vehicles);
      if (vRes.vehicles.length > 0 && !vehicleId) {
        setVehicleId(vRes.vehicles[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load claims');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setSubmitting(true);
    try {
      const amountMinor = Math.round(Number(requestedDollars) * 100);
      const res = await apiFetch<{
        claimId: string;
        localClaimRef: string;
        screening: { casesCreated: number; highestPriority: string } | null;
      }>('/api/claims', {
        method: 'POST',
        body: JSON.stringify({
          vehicleId,
          incidentOccurredAt: new Date(occurredAt).toISOString(),
          incidentTimezone: 'UTC',
          dateConfidence: 'exact',
          incidentLocationBand: locationBand,
          privateIncidentRef,
          narrative,
          requestedAmountMinor: amountMinor,
          currency: 'USD',
          submitImmediately: true,
          damageItems: [
            {
              componentCode,
              side,
              locationDetail,
              damageType,
              severity,
              description: damageDesc,
              estimatedCostMinor: amountMinor,
            },
          ],
        }),
      });
      setSuccessMsg(
        `Claim ${res.localClaimRef} created & screened. Overlap cases flagged: ${
          res.screening?.casesCreated ?? 0
        } (${res.screening?.highestPriority ?? 'none'}).`
      );
      setShowForm(false);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Claims & Intake</h1>
          <p className="text-sm text-slate-500">
            Submit claims, automatically run cross-insurer duplicate screening, and track lifecycle.
          </p>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {showForm ? 'Close Form' : 'New Claim Intake'}
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}
      {successMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {successMsg}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-xl border border-slate-200 p-6 space-y-5 shadow-sm"
        >
          <h2 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-3">
            Submit New Insurance Claim (Auto-Screens Against Consortium)
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Registered Vehicle
              </label>
              <select
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                required
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.vehicle_ref} — {v.model_year} {v.make} {v.model}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Incident Date & Time
              </label>
              <input
                type="datetime-local"
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Requested Amount (USD)
              </label>
              <input
                type="number"
                min="1"
                value={requestedDollars}
                onChange={(e) => setRequestedDollars(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Location Band
              </label>
              <input
                type="text"
                value={locationBand}
                onChange={(e) => setLocationBand(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Private Incident Reference
              </label>
              <input
                type="text"
                value={privateIncidentRef}
                onChange={(e) => setPrivateIncidentRef(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Damaged Component
              </label>
              <select
                value={componentCode}
                onChange={(e) => setComponentCode(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              >
                {VEHICLE_COMPONENT_CODES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Side</label>
              <select
                value={side}
                onChange={(e) => setSide(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              >
                {VEHICLE_SIDES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Damage Type</label>
              <select
                value={damageType}
                onChange={(e) => setDamageType(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              >
                {DAMAGE_TYPES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Severity</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              >
                {DAMAGE_SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Location Detail
              </label>
              <input
                type="text"
                value={locationDetail}
                onChange={(e) => setLocationDetail(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Component Damage Description
              </label>
              <input
                type="text"
                value={damageDesc}
                onChange={(e) => setDamageDesc(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Restricted-Access Incident Narrative
            </label>
            <textarea
              rows={2}
              value={narrative}
              onChange={(e) => setNarrative(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              required
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Submitting & Screening...' : 'Submit Claim & Run Screening'}
            </button>
          </div>
        </form>
      )}

      {/* Claims Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3 font-medium">Claim Ref</th>
                <th className="px-5 py-3 font-medium">Insurer</th>
                <th className="px-5 py-3 font-medium">Vehicle Ref</th>
                <th className="px-5 py-3 font-medium">Incident Date</th>
                <th className="px-5 py-3 font-medium">Requested</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Overlaps</th>
                <th className="px-5 py-3 font-medium">Avalanche</th>
                <th className="px-5 py-3 font-medium text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {claims.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3 font-mono font-semibold text-slate-900">
                    {c.local_claim_ref}
                  </td>
                  <td className="px-5 py-3 text-slate-700">{c.insurer_name}</td>
                  <td className="px-5 py-3 font-mono text-slate-700">{c.vehicle_ref}</td>
                  <td className="px-5 py-3 text-slate-500">{formatDateTime(c.occurred_at)}</td>
                  <td className="px-5 py-3 font-medium text-slate-900">
                    {formatMoney(c.requested_amount_minor, c.currency)}
                  </td>
                  <td className="px-5 py-3">
                    <StatusBadge value={c.status} />
                  </td>
                  <td className="px-5 py-3">
                    {Number(c.overlap_count ?? 0) > 0 ? (
                      <Link
                        href="/investigations"
                        className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-medium hover:underline"
                      >
                        {c.overlap_count} flagged
                      </Link>
                    ) : (
                      <span className="text-slate-400">0</span>
                    )}
                  </td>
                  <td className="px-5 py-3">
                    <StatusBadge value={c.chain_status} />
                  </td>
                  <td className="px-5 py-3 text-right">
                    <Link
                      href={`/claims/${c.id}`}
                      className="inline-flex items-center gap-1 text-teal-700 font-medium hover:underline"
                    >
                      Open <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
