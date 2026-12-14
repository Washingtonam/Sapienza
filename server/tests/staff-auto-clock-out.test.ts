import { describe, expect, it } from 'vitest';
import { schoolTimeToUtc, staffShiftAutoClockOutAt } from '../src/services/staff-auto-clock-out.js';

describe('staff automatic clock-out cutoff', () => {
  it('converts the configured school time to UTC', () => {
    const cutoff = schoolTimeToUtc(new Date('2026-12-14T12:00:00.000Z'), '18:00', 'Africa/Lagos');
    expect(cutoff.toISOString()).toBe('2026-12-14T17:00:00.000Z');
  });

  it('uses the timezone offset for the selected school timezone', () => {
    const summerCutoff = schoolTimeToUtc(new Date('2026-07-14T12:00:00.000Z'), '18:00', 'America/New_York');
    const winterCutoff = schoolTimeToUtc(new Date('2026-12-14T12:00:00.000Z'), '18:00', 'America/New_York');
    expect(summerCutoff.toISOString()).toBe('2026-07-14T22:00:00.000Z');
    expect(winterCutoff.toISOString()).toBe('2026-12-14T23:00:00.000Z');
  });

  it('uses the next day cutoff for shifts started after the daily cutoff', () => {
    const cutoff = staffShiftAutoClockOutAt(new Date('2026-12-14T18:30:00.000Z'), '18:00', 'Africa/Lagos');
    expect(cutoff.toISOString()).toBe('2026-12-15T17:00:00.000Z');
  });
});
