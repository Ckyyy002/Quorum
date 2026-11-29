import { deactivateProblem, reactivateProblem } from './account-status';

describe('account status rules', () => {
  const active = { id: 'u1', deactivatedAt: null };
  const inactive = { id: 'u1', deactivatedAt: new Date('2026-11-29T00:00:00Z') };

  it('lets the Admin deactivate another active account', () => {
    expect(deactivateProblem('admin', active)).toBeNull();
  });

  it('refuses deactivating your own account', () => {
    expect(deactivateProblem('u1', active)).toBe('SELF');
  });

  it('refuses deactivating an account that is already inactive', () => {
    expect(deactivateProblem('admin', inactive)).toBe('ALREADY');
  });

  it('reactivates only an inactive account', () => {
    expect(reactivateProblem(inactive)).toBeNull();
    expect(reactivateProblem(active)).toBe('ALREADY');
  });
});
