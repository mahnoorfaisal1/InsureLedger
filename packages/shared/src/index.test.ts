import { describe, expect, it } from 'vitest';
import { canTransitionClaimStatus, formatMinorCurrency } from './index.js';

describe('Claim state machine', () => {
  it('allows valid transitions', () => {
    expect(canTransitionClaimStatus('draft', 'submitted')).toBe(true);
    expect(canTransitionClaimStatus('submitted', 'screening')).toBe(true);
    expect(canTransitionClaimStatus('under_review', 'approved')).toBe(true);
    expect(canTransitionClaimStatus('approved', 'payment_pending')).toBe(true);
    expect(canTransitionClaimStatus('repaired', 'closed')).toBe(true);
  });

  it('blocks invalid transitions', () => {
    expect(canTransitionClaimStatus('draft', 'paid')).toBe(false);
    expect(canTransitionClaimStatus('closed', 'submitted')).toBe(false);
    expect(canTransitionClaimStatus('rejected', 'approved')).toBe(false);
  });

  it('formats minor currency units properly', () => {
    expect(formatMinorCurrency(425050, 'USD')).toBe('$4,250.50');
  });
});
