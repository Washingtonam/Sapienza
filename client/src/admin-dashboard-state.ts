export type AdminDashboardViewState = 'loading' | 'error' | 'overview' | 'empty';

export function getAdminDashboardViewState(hasDashboard: boolean, loading: boolean, hasError: boolean): AdminDashboardViewState {
  if (hasDashboard) return 'overview';
  if (loading) return 'loading';
  if (hasError) return 'error';
  return 'empty';
}
