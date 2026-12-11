import { describe, expect, it } from 'vitest';
import { StaffClockRecord } from '../src/models/StaffClockRecord.js';

describe('staff clock records', () => {
  it('enforces only one active shift per staff account', () => {
    const activeShiftIndex = StaffClockRecord.schema.indexes().find(([fields, options]) => fields.userId === 1 && options.unique);
    expect(activeShiftIndex?.[1].partialFilterExpression).toEqual({ isActive: true });
  });
});
