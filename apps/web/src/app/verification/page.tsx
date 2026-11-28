'use client';

import React, { useEffect, useState } from 'react';
import { SearchCheck, Lock, ShieldAlert, ExternalLink } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { StatusBadge } from '@/components/StatusBadge';

export default function VerificationPage() {
  const [vehicles, setVehicles] = useState<Array<{ vehicle_ref: string; make: string; model: string; model_year: number }>>([]);
  const [vehicleRef, setVehicleRef] = useState('VEH-3D7E11B89A');
  const [purpose, setPurpose] = useState('Pre-adjudication duplicate damage screening');
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiFetch<{ vehicles: typeof vehicles }>('/api/vehicles')
      .then((res) => setVehicles(res.vehicles))
      .catch(() => {});
  }, []);

  const handleQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch('/api/verification/cross-insurer', {
        method: 'POST',
        body: JSON.stringify({ vehicleRef, purpose }),
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Query failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Cross-Insurer Verification Lookup</h1>
        <p className="text-sm text-slate-500">
          Query permitted consortium screening summaries by pseudonymous vehicle reference. Private narratives, VINs, and owner identities are never disclosed.
        </p>
      </div>

      <form
        onSubmit={handleQuery}
        className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 md:grid-cols-3 gap-4 items-end"
      >
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Consortium Vehicle Ref
          </label>
          <input
            type="text"
            value={vehicleRef}
            onChange={(e) => setVehicleRef(e.target.value)}
            list="vehicle-refs"
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
            required
          />
          <datalist id="vehicle-refs">
            {vehicles.map((v) => (
              <option key={v.vehicle_ref} value={v.vehicle_ref}>
                {v.model_year} {v.make} {v.model}
              </option>
            ))}
          </datalist>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Audited Lookup Purpose
          </label>
          <input
            type="text"
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
            required
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer"
        >
          <SearchCheck className="w-4 h-4 text-teal-400" />
          {loading ? 'Querying Consortium...' : 'Run Permitted Lookup'}
        </button>
      </form>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      {result && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <div className="text-xs text-slate-500">Disclosure Classification</div>
              <div className="mt-1">
                <StatusBadge value={result.disclosureStatus} />
              </div>
            </div>
            {result.vehicle && (
              <div className="text-xs text-right">
                <div className="font-mono font-semibold text-slate-900">
                  {result.vehicle.vehicleRef}
                </div>
                <div className="text-slate-500">
                  {result.vehicle.year} {result.vehicle.make} {result.vehicle.model}
                </div>
              </div>
            )}
          </div>

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
            <Lock className="w-4 h-4 text-teal-600 shrink-0" />
            Privacy Boundary Active: Owner identity, VIN, private narratives, and payout amounts from external insurers are withheld.
          </div>

          {result.records.length === 0 ? (
            <div className="text-xs text-slate-500 py-4 text-center">
              No matching consortium records found for this vehicle reference.
            </div>
          ) : (
            <div className="space-y-3">
              {result.records.map((rec: any) => (
                <div
                  key={rec.claimId}
                  className="p-4 rounded-lg border border-slate-200 flex flex-wrap items-start justify-between gap-4 text-xs"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">{rec.sourceInsurer}</span>
                      <span className="font-mono text-slate-500">({rec.consortiumClaimRef})</span>
                      {!rec.isOwnInsurer && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[11px]">
                          <ShieldAlert className="w-3 h-3" /> External Insurer Summary
                        </span>
                      )}
                    </div>
                    <div className="text-slate-600">
                      Incident Date Band: <strong>{rec.incidentDateBand}</strong> · Evidence Files:{' '}
                      <strong>{rec.evidenceCount}</strong>
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {rec.components.map((cmp: any, i: number) => (
                        <span
                          key={i}
                          className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px]"
                        >
                          {cmp.component_code} ({cmp.side}, {cmp.damage_type})
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <StatusBadge value={rec.claimStatus} />
                      <StatusBadge value={rec.paymentStatus} />
                      <StatusBadge value={rec.repairStatus} />
                    </div>
                    {rec.chainRef && (
                      <a
                        href={`https://testnet.snowtrace.io/tx/${rec.chainRef}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-teal-700 hover:underline font-mono text-[11px]"
                      >
                        Avalanche Tx <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
