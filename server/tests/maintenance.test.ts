import { describe, expect, it } from 'vitest';
import { canTransitionMaintenanceStatus, type MaintenanceStatus } from '../src/services/maintenance.js';

describe('maintenance request lifecycle', () => {
  it('only permits forward approval and repair transitions', () => {
    const transitions: Array<[MaintenanceStatus, MaintenanceStatus]> = [
      ['submitted', 'approved'],
      ['submitted', 'rejected'],
      ['approved', 'in_progress'],
      ['approved', 'rejected'],
      ['in_progress', 'completed'],
      ['in_progress', 'rejected']
    ];
    for (const [current, next] of transitions) expect(canTransitionMaintenanceStatus(current, next)).toBe(true);
  });

  it('prevents reopening or skipping lifecycle stages', () => {
    const invalid: Array<[MaintenanceStatus, MaintenanceStatus]> = [
      ['submitted', 'in_progress'],
      ['approved', 'completed'],
      ['completed', 'in_progress'],
      ['rejected', 'approved']
    ];
    for (const [current, next] of invalid) expect(canTransitionMaintenanceStatus(current, next)).toBe(false);
  });
});
