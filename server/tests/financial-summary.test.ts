import { it, expect } from 'vitest';
import { pastGrace } from '../src/routes/financial-summary.js';
it('counts complete statement weeks and grace days in Lagos, including late instalments', () => {
  const start = new Date('2026-01-01');
  const late = new Date('2026-01-15');
  const before = new Date('2026-01-09T22:59:59Z');
  const after = new Date('2026-01-09T23:00:00Z');
  expect(pastGrace(start, start, 1, 2, before)).toBe(false);
  expect(pastGrace(start, start, 1, 2, after)).toBe(true);
  expect(pastGrace(start, late, 1, 2, new Date('2026-01-17'))).toBe(false);
  expect(pastGrace(start, late, 1, 2, new Date('2026-01-18'))).toBe(true);
  expect(pastGrace(undefined, start, 1, 2, after)).toBeNull();
});
