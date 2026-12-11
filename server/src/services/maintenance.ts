export type MaintenanceStatus = 'submitted' | 'approved' | 'in_progress' | 'completed' | 'rejected';

const allowedTransitions: Record<MaintenanceStatus, MaintenanceStatus[]> = {
  submitted: ['approved', 'rejected'],
  approved: ['in_progress', 'rejected'],
  in_progress: ['completed', 'rejected'],
  completed: [],
  rejected: []
};

export function canTransitionMaintenanceStatus(current: MaintenanceStatus, next: MaintenanceStatus) {
  return allowedTransitions[current].includes(next);
}
