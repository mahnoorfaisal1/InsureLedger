'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAccount, useConnect, useDisconnect } from 'wagmi';
import {
  ShieldCheck,
  LayoutDashboard,
  FileText,
  Car,
  SearchCheck,
  AlertTriangle,
  Lock,
  Blocks,
  History,
  LogOut,
  Menu,
  Wallet,
  Building2,
  X,
} from 'lucide-react';
import { useAuth } from './Providers';
import { apiFetch } from '@/lib/api';

const NAV_ITEMS = [
  { href: '/', label: 'Consortium Overview', icon: LayoutDashboard },
  { href: '/claims', label: 'Claims & Intake', icon: FileText },
  { href: '/investigations', label: 'Overlap Investigations', icon: AlertTriangle },
  { href: '/verification', label: 'Cross-Insurer Lookup', icon: SearchCheck },
  { href: '/vehicles', label: 'Vehicle Registry', icon: Car },
  { href: '/evidence', label: 'Evidence & Integrity', icon: Lock },
  { href: '/blockchain', label: 'Avalanche Fuji Ledger', icon: Blocks },
  { href: '/audit', label: 'Audit Trail', icon: History },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAuth();
  const { address, isConnected } = useAccount();
  const { connect, connectors } = useConnect();
  const { disconnect } = useDisconnect();
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [chainStatus, setChainStatus] = useState<{
    network: string;
    chainName: string;
    rpcConnected: boolean;
    latestBlock: string | null;
  } | null>(null);

  useEffect(() => {
    if (!loading && !user && pathname !== '/login') {
      router.push('/login');
    }
  }, [loading, user, pathname, router]);

  useEffect(() => {
    if (user) {
      apiFetch<typeof chainStatus>('/api/chain/status')
        .then(setChainStatus)
        .catch(() => {});
    }
  }, [user]);

  if (pathname === '/login') {
    return <>{children}</>;
  }

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-200">
        <div className="flex items-center gap-3 text-sm font-medium">
          <ShieldCheck className="w-5 h-5 text-teal-400 animate-pulse" />
          Loading InsureLedger Consortium Workspace...
        </div>
      </div>
    );
  }

  const activeInsurer = user.roles.find((r) => r.insurerId === user.activeInsurerId);

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {isMobileNavOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          className="fixed inset-0 z-40 bg-slate-950/50 md:hidden"
          onClick={() => setIsMobileNavOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        id="app-sidebar"
        className={`fixed inset-y-0 z-50 w-64 bg-slate-950 text-slate-100 flex flex-col shrink-0 border-r border-slate-800 transition-[left] duration-200 md:static md:inset-auto md:z-auto md:left-auto md:transition-none md:visible ${
          isMobileNavOpen ? 'left-0 visible' : '-left-64 invisible'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between gap-2.5 border-b border-slate-800 md:justify-start">
          <div className="w-8 h-8 rounded-lg bg-teal-500/15 border border-teal-500/30 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-teal-400" />
          </div>
          <div className="flex-1 md:flex-none">
            <div className="font-semibold text-sm tracking-tight text-white">InsureLedger</div>
            <div className="text-[11px] text-slate-400">Consortium Fraud Prevention</div>
          </div>
          <button
            type="button"
            aria-label="Close navigation menu"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-900 md:hidden"
            onClick={() => setIsMobileNavOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tenant / Organization Badge */}
        <div className="px-4 py-3 border-b border-slate-800/80 bg-slate-900/50">
          <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
            <Building2 className="w-3.5 h-3.5 text-teal-400" />
            <span>Active Tenant Context</span>
          </div>
          <div className="text-xs font-semibold text-white truncate">
            {activeInsurer?.insurerName || 'Platform Consortium Admin'}
          </div>
          <div className="text-[11px] text-teal-400 capitalize mt-0.5">
            {user.activeRole.replace(/_/g, ' ')}
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setIsMobileNavOpen(false)}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-teal-500/15 text-teal-300 border border-teal-500/25'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="text-xs">
            <div className="font-medium text-slate-200 truncate">{user.displayName}</div>
            <div className="text-slate-400 truncate text-[11px]">{user.email}</div>
          </div>
          <button
            onClick={async () => {
              await logout();
              router.push('/login');
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Switch Persona / Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              aria-expanded={isMobileNavOpen}
              aria-controls="app-sidebar"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 md:hidden"
              onClick={() => setIsMobileNavOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
              <span
                className={`w-2 h-2 rounded-full ${
                  chainStatus?.rpcConnected ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {chainStatus?.chainName || 'Avalanche Fuji'}
              {chainStatus?.latestBlock ? ` · Block #${chainStatus.latestBlock}` : ''}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {isConnected && address ? (
              <button
                onClick={() => disconnect()}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5" />
                {address.slice(0, 6)}...{address.slice(-4)}
              </button>
            ) : (
              <button
                onClick={() => {
                  const injected = connectors[0];
                  if (injected) connect({ connector: injected });
                }}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5" />
                Connect Wallet
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-6 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
