'use client';

import React, { useEffect, useState } from 'react';
import { Blocks, ExternalLink, RefreshCw, Send } from 'lucide-react';
import { apiFetch, formatDateTime } from '@/lib/api';
import { StatusBadge } from '@/components/StatusBadge';

export default function BlockchainPage() {
  const [status, setStatus] = useState<any>(null);
  const [outbox, setOutbox] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const load = async () => {
    const [sRes, oRes] = await Promise.all([
      apiFetch('/api/chain/status'),
      apiFetch<{ outbox: any[] }>('/api/chain/outbox'),
    ]);
    setStatus(sRes);
    setOutbox(oRes.outbox);
  };

  useEffect(() => {
    load();
  }, []);

  const dispatch = async (claimId: string) => {
    setLoadingId(claimId);
    setMsg('');
    try {
      const res = await apiFetch<{ status: string; txHash?: string; error?: string }>(
        `/api/chain/outbox/${claimId}/dispatch`,
        { method: 'POST' }
      );
      setMsg(
        res.status === 'confirmed'
          ? `Confirmed on ${status?.chainName}! Tx: ${res.txHash}`
          : res.error || `Status: ${res.status}`
      );
      load();
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Avalanche Fuji Verification Ledger</h1>
          <p className="text-sm text-slate-500">
            Idempotent transactional outbox for on-chain claim, vehicle reference, and damage commitments.
          </p>
        </div>
        <button
          onClick={load}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {status && (
        <div className="bg-slate-950 text-slate-100 rounded-xl p-5 border border-slate-800 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
          <div>
            <div className="text-slate-400">Network</div>
            <div className="font-semibold text-sm mt-0.5 flex items-center gap-1.5">
              <Blocks className="w-4 h-4 text-teal-400" />
              {status.chainName} ({status.chainId})
            </div>
          </div>
          <div>
            <div className="text-slate-400">RPC Connectivity</div>
            <div className="mt-1">
              <StatusBadge value={status.rpcConnected ? 'active' : 'failed'} />
              {status.latestBlock && (
                <span className="ml-2 font-mono text-slate-300">#{status.latestBlock}</span>
              )}
            </div>
          </div>
          <div>
            <div className="text-slate-400">Registry Contract</div>
            <div className="font-mono text-[11px] break-all mt-0.5 text-teal-300">
              {status.registryAddress || 'Not yet deployed'}
            </div>
          </div>
          <div>
            <div className="text-slate-400">Relayer Signer</div>
            <div className="font-mono text-[11px] break-all mt-0.5 text-slate-300">
              {status.writerAddress || 'Not configured in .env'}
            </div>
          </div>
        </div>
      )}

      {msg && (
        <div className="p-3 rounded-lg bg-slate-100 border border-slate-300 text-xs text-slate-800">
          {msg}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-5 py-3 font-medium">Claim Ref</th>
              <th className="px-5 py-3 font-medium">Event</th>
              <th className="px-5 py-3 font-medium">Payload Hash</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 font-medium">Transaction</th>
              <th className="px-5 py-3 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {outbox.map((row) => (
              <tr key={row.id} className="hover:bg-slate-50/70">
                <td className="px-5 py-3 font-mono font-semibold text-slate-900">
                  {row.local_claim_ref || row.aggregate_id.slice(0, 8)}
                </td>
                <td className="px-5 py-3 text-slate-700">{row.event_type}</td>
                <td className="px-5 py-3 font-mono text-[11px] text-slate-500">
                  {row.payload_hash.slice(0, 18)}...
                </td>
                <td className="px-5 py-3">
                  <StatusBadge value={row.status} />
                </td>
                <td className="px-5 py-3 font-mono text-[11px]">
                  {row.tx_hash ? (
                    <a
                      href={`${status?.explorerUrl || 'https://testnet.snowtrace.io'}/tx/${row.tx_hash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-teal-700 hover:underline inline-flex items-center gap-1"
                    >
                      {row.tx_hash.slice(0, 14)}... (Block #{row.block_number})
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <span className="text-slate-400">{formatDateTime(row.created_at)}</span>
                  )}
                </td>
                <td className="px-5 py-3 text-right">
                  {row.status !== 'confirmed' && (
                    <button
                      onClick={() => dispatch(row.aggregate_id)}
                      disabled={loadingId === row.aggregate_id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 text-white hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3 h-3" />
                      {loadingId === row.aggregate_id ? 'Sending...' : 'Dispatch'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
