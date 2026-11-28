'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck, ArrowRight, Building2, Lock } from 'lucide-react';
import { apiFetch, setStoredToken } from '@/lib/api';
import { useAuth, type UserSession } from '@/components/Providers';

const DEMO_PERSONAS = [
  {
    label: 'ApexShield Claims Officer',
    insurer: 'Insurer 1 · ApexShield',
    email: 'officer@apexshield.example',
    role: 'Claims Officer',
  },
  {
    label: 'Meridian Mutual Officer',
    insurer: 'Insurer 2 · Meridian Mutual',
    email: 'officer@meridian.example',
    role: 'Claims Officer (Investigator)',
  },
  {
    label: 'Meridian Mutual Approver',
    insurer: 'Insurer 2 · Meridian Mutual',
    email: 'approver@meridian.example',
    role: 'Approver (Separation of Duties)',
  },
  {
    label: 'Crestline Casualty Officer',
    insurer: 'Insurer 3 · Crestline Casualty',
    email: 'officer@crestline.example',
    role: 'Claims Officer',
  },
  {
    label: 'Platform Consortium Admin',
    insurer: 'Consortium Governance',
    email: 'admin@insureledger.example',
    role: 'Platform Admin',
  },
];

export default function LoginPage() {
  const router = useRouter();
  const { setUser } = useAuth();
  const [email, setEmail] = useState('officer@meridian.example');
  const [password, setPassword] = useState('DemoPass123!');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const performLogin = async (loginEmail: string, loginPassword: string) => {
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: UserSession }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      setStoredToken(res.token);
      setUser(res.user);
      router.push('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
      <div className="max-w-4xl w-full grid md:grid-cols-2 gap-8 items-stretch">
        {/* Left Brand Panel */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 flex flex-col justify-between text-white">
          <div>
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 rounded-xl bg-teal-500/15 border border-teal-500/30 flex items-center justify-center">
                <ShieldCheck className="w-6 h-6 text-teal-400" />
              </div>
              <div>
                <h1 className="text-xl font-semibold tracking-tight">InsureLedger</h1>
                <p className="text-xs text-slate-400">Avalanche Consortium Verification</p>
              </div>
            </div>

            <h2 className="text-2xl font-semibold leading-snug mb-3">
              Multi-Insurer Claim Verification Without Sharing Private Data
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed mb-6">
              Detect duplicate vehicle damage claims across independent insurers using pseudonymous
              vehicle commitments, explainable multi-signal screening, encrypted evidence integrity,
              and Avalanche Fuji attestations.
            </p>
          </div>

          <div className="space-y-2.5 text-xs text-slate-300 border-t border-slate-800 pt-5">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-teal-400" />
              <span>3 Isolated Consortium Insurers (ApexShield, Meridian, Crestline)</span>
            </div>
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-teal-400" />
              <span>Keyed VIN Commitments & AES-256-GCM Encrypted Evidence</span>
            </div>
          </div>
        </div>

        {/* Right Login + Quick Demo Personas */}
        <div className="bg-white rounded-2xl p-8 shadow-xl border border-slate-200 flex flex-col justify-between">
          <div>
            <h3 className="text-lg font-semibold text-slate-900 mb-1">Sign in to Consortium</h3>
            <p className="text-xs text-slate-500 mb-6">
              Select a synthetic demo persona below or enter credentials.
            </p>

            {error && (
              <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {error}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                performLogin(email, password);
              }}
              className="space-y-4 mb-6"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Authenticating...' : 'Sign In'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>

          <div className="border-t border-slate-200 pt-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
              One-Click Demo Personas (Password: DemoPass123!)
            </div>
            <div className="space-y-1.5">
              {DEMO_PERSONAS.map((p) => (
                <button
                  key={p.email}
                  type="button"
                  onClick={() => {
                    setEmail(p.email);
                    setPassword('DemoPass123!');
                    performLogin(p.email, 'DemoPass123!');
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg border border-slate-200 hover:border-teal-400 hover:bg-teal-50/50 transition-colors flex items-center justify-between cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-800">{p.label}</div>
                    <div className="text-[11px] text-slate-500">{p.insurer}</div>
                  </div>
                  <span className="text-[11px] font-medium text-teal-700">Sign in →</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
