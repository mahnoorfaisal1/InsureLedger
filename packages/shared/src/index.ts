export * from './enums.js';
export * from './validation.js';

export interface SignalMatch {
  signalName: string;
  weight: number;
  score: number;
  maxScore: number;
  explanation: string;
  evidence?: Record<string, unknown>;
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  roles: Array<{
    role: string;
    insurerId: string | null;
    insurerName?: string | null;
  }>;
  activeInsurerId: string | null;
  activeRole: string;
}

export function formatMinorCurrency(amountMinor: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format(amountMinor / 100);
}
