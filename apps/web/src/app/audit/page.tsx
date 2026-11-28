'use client';

import React, { useEffect, useState } from 'react';
import { apiFetch, formatDateTime } from '@/lib/api';

export default function AuditPage() {
  const [events, setEvents] = useState<any[]>([]);

  useEffect(() => {
    apiFetch<{ events: any[] }>('/api/chain/audit')
      .then((res) => setEvents(res.events))
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Append-Only Audit Trail</h1>
        <p className="text-sm text-slate-500">
          Every login, claim creation, cross-insurer lookup, investigation decision, and evidence verification is recorded.
        </p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-5 py-3 font-medium">Timestamp</th>
              <th className="px-5 py-3 font-medium">Action</th>
              <th className="px-5 py-3 font-medium">Actor</th>
              <th className="px-5 py-3 font-medium">Insurer</th>
              <th className="px-5 py-3 font-medium">Target</th>
              <th className="px-5 py-3 font-medium">Reason</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {events.map((ev) => (
              <tr key={ev.id} className="hover:bg-slate-50/70">
                <td className="px-5 py-3 text-slate-500 whitespace-nowrap">
                  {formatDateTime(ev.created_at)}
                </td>
                <td className="px-5 py-3 font-mono font-semibold text-slate-800">{ev.action}</td>
                <td className="px-5 py-3 text-slate-700">{ev.actor_name || 'System'}</td>
                <td className="px-5 py-3 text-slate-600">{ev.insurer_name || 'Consortium'}</td>
                <td className="px-5 py-3 font-mono text-[11px] text-slate-500">
                  {ev.target_type}:{ev.target_id.slice(0, 8)}
                </td>
                <td className="px-5 py-3 text-slate-600 max-w-xs truncate">{ev.reason || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
