import React from 'react';

const STYLES: Record<string, string> = {
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  confirmed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  paid: 'bg-teal-50 text-teal-700 border-teal-200',
  repaired: 'bg-teal-50 text-teal-700 border-teal-200',
  verified: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  new_damage: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  low: 'bg-slate-100 text-slate-700 border-slate-200',
  under_review: 'bg-amber-50 text-amber-700 border-amber-200',
  review_required: 'bg-amber-50 text-amber-700 border-amber-200',
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  pending_config: 'bg-slate-100 text-slate-600 border-slate-300',
  submitted: 'bg-sky-50 text-sky-700 border-sky-200',
  high_priority: 'bg-rose-50 text-rose-700 border-rose-200',
  same_damage: 'bg-rose-50 text-rose-700 border-rose-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  failed: 'bg-rose-50 text-rose-700 border-rose-200',
  suspended: 'bg-rose-50 text-rose-700 border-rose-200',
  resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  open: 'bg-amber-50 text-amber-700 border-amber-200',
};

export function StatusBadge({ value }: { value: string | null | undefined }) {
  const key = (value || 'unknown').toLowerCase();
  const cls = STYLES[key] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${cls}`}
    >
      {(value || 'unknown').replace(/_/g, ' ')}
    </span>
  );
}
