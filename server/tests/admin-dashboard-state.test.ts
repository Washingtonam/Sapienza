import { describe, expect, it } from 'vitest';
import { getAdminDashboardViewState } from '../../client/src/admin-dashboard-state.js';

describe('admin dashboard refresh view state', () => {
  it('keeps the existing overview visible while refreshed data is loading', () => {
    expect(getAdminDashboardViewState(true, true, false)).toBe('overview');
  });

  it('shows loading only before the first successful dashboard load', () => {
    expect(getAdminDashboardViewState(false, true, false)).toBe('loading');
  });

  it('retains the overview after refresh errors and shows a fatal error without stale data', () => {
    expect(getAdminDashboardViewState(true, false, true)).toBe('overview');
    expect(getAdminDashboardViewState(false, false, true)).toBe('error');
  });
});
