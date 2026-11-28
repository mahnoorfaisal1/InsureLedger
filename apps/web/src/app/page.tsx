'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Building2,
  FileText,
  AlertTriangle,
  Blocks,
  ArrowUpRight,
  ShieldAlert,
  CheckCircle2,
} from 'lucide-react';
import { apiFetch, formatMoney } from '@/lib/api';
import { useAuth } from '@/components/Providers';
import { StatusBadge } from '@/components/StatusBadge';

interface Insurer {
  id: string;
  code: string;
  display_name: string;
  legal_name: string;
  status: string;
  wallet_address: string | null;
}

interface ClaimSummary {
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
  overlap_count?: number;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [insurers, setInsurers] = useState<Insurer[]>([]);
  const [claims, setClaims] = useState<ClaimSummary[]>([]);
  const [investigations, setInvestigations] = useState<Array<{ id: string; investigation_status: string; priority: string }>>([]);
  const [error, setError] = useState('');

  const loadData = async () => {
    try {
      const [insRes, clmRes, invRes] = await Promise.all([
        apiFetch<{ insurers: Insurer[] }>('/api/insurers'),
        apiFetch<{ claims: ClaimSummary[] }>('/api/claims'),
        apiFetch<{ investigations: Array<{ id: string; investigation_status: string; priority: string }> }>(
          '/api/verification/investigations'
        ),
      ]);
      setInsurers(insRes.insurers);
      setClaims(clmRes.claims);
      setInvestigations(invRes.investigations);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const toggleInsurerStatus = async (insurer: Insurer) => {
    const nextStatus = insurer.status === 'active' ? 'suspended' : 'active';
    try {
      await apiFetch(`/api/insurers/${insurer.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          reason: `Consortium governance action: set to ${nextStatus}`,
        }),
      });
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update insurer');
    }
  };

  const openInvestigations = investigations.filter((i) => i.investigation_status === 'open').length;
  const confirmedChain = claims.filter((c) => c.chain_status === 'confirmed').length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Consortium Command Center</h1>
          <p className="text-sm text-slate-500">
            Tenant-isolated claim operations with shared Avalanche verification commitments.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            href="/verification"
            className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-700"
          >
            Cross-Insurer Lookup
          </Link>
          <Link
            href="/claims"
            className="px-3.5 py-2 rounded-lg text-xs font-medium bg-teal-600 hover:bg-teal-700 text-white"
          >
            + Submit New Claim
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
            <span>Consortium Insurers</span>
            <Building2 className="w-4 h-4 text-teal-600" />
          </div>
          <div className="text-2xl font-semibold text-slate-900">
            {insurers.filter((i) => i.status === 'active').length} / {insurers.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">Active verified participants</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
            <span>Accessible Claims</span>
            <FileText className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-semibold text-slate-900">{claims.length}</div>
          <div className="text-xs text-slate-500 mt-1">Scoped to your active tenant</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
            <span>Open Overlap Cases</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-semibold text-slate-900">{openInvestigations}</div>
          <div className="text-xs text-slate-500 mt-1">Flagged for human investigation</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-2">
            <span>On-Chain Attestations</span>
            <Blocks className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-semibold text-slate-900">{confirmedChain}</div>
          <div className="text-xs text-slate-500 mt-1">Confirmed on Avalanche</div>
        </div>
      </div>

      {/* Consortium Insurers */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Consortium Member Insurers</h2>
            <p className="text-xs text-slate-500">
              Each insurer operates an isolated private database while sharing pseudonymous commitments.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3 font-medium">Code</th>
                <th className="px-5 py-3 font-medium">Insurer Name</th>
                <th className="px-5 py-3 font-medium">Consortium Wallet</th>
                <th className="px-5 py-3 font-medium">Status</th>
                {user?.activeRole === 'platform_admin' && (
                  <th className="px-5 py-3 font-medium text-right">Governance</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {insurers.map((ins) => (
                <tr key={ins.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3 font-mono font-semibold text-slate-700">{ins.code}</td>
                  <td className="px-5 py-3">
                    <div className="font-medium text-slate-900">{ins.display_name}</div>
                    <div className="text-[11px] text-slate-500">{ins.legal_name}</div>
                  </td>
                  <td className="px-5 py-3 font-mono text-slate-500">
                    {ins.wallet_address ? `${ins.wallet_address.slice(0, 10)}...${ins.wallet_address.slice(-6)}` : '—'}
                  </td>
                  <td className="px-5 py-3">
                    <StatusBadge value={ins.status} />
                  </td>
                  {user?.activeRole === 'platform_admin' && (
                    <td className="px-5 py-3 text-right">
                      <button
                        onClick={() => toggleInsurerStatus(ins)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 text-xs font-medium hover:bg-slate-100 cursor-pointer"
                      >
                        {ins.status === 'active' ? (
                          <>
                            <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                            Suspend
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            Activate
                          </>
                        )}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Claims */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Your Tenant Claims</h2>
            <p className="text-xs text-slate-500">
              Other insurers’ private claims are strictly isolated and hidden from this view.
            </p>
          </div>
          <Link href="/claims" className="text-xs font-medium text-teal-700 hover:underline">
            View all →
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3 font-medium">Claim Ref</th>
                <th className="px-5 py-3 font-medium">Vehicle Ref</th>
                <th className="px-5 py-3 font-medium">Requested</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Overlaps</th>
                <th className="px-5 py-3 font-medium">Chain</th>
                <th className="px-5 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {claims.slice(0, 6).map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3 font-mono font-semibold text-slate-900">
                    {c.local_claim_ref}
                  </td>
                  <td className="px-5 py-3">
                    <div className="font-mono text-slate-700">{c.vehicle_ref}</div>
                    <div className="text-[11px] text-slate-500">
                      {c.make} {c.model}
                    </div>
                  </td>
                  <td className="px-5 py-3 font-medium text-slate-900">
                    {formatMoney(c.requested_amount_minor, c.currency)}
                  </td>
                  <td className="px-5 py-3">
                    <StatusBadge value={c.status} />
                  </td>
                  <td className="px-5 py-3">
                    {Number(c.overlap_count ?? 0) > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-medium">
                        {c.overlap_count} flagged
                      </span>
                    ) : (
                      <span className="text-slate-400">None</span>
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
                      Inspect <ArrowUpRight className="w-3.5 h-3.5" />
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
