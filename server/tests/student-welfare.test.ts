import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { StudentConductRecord } from '../src/models/StudentConductRecord.js';
import { StudentHealthRecord } from '../src/models/StudentHealthRecord.js';

describe('student welfare records', () => {
  it('requires a guardian-visible update on a health visit', () => {
    const record = new StudentHealthRecord({
      studentId: new Types.ObjectId(),
      visitReason: 'Minor headache',
      loggedBy: new Types.ObjectId()
    });
    expect(record.validateSync()?.errors.guardianSummary).toBeDefined();
  });

  it('requires guardian-visible summaries for conduct records', () => {
    const record = new StudentConductRecord({
      studentId: new Types.ObjectId(),
      recordType: 'commendation',
      category: 'Service',
      description: 'Helped a classmate complete a project.',
      recordedBy: new Types.ObjectId()
    });
    expect(record.validateSync()?.errors.guardianSummary).toBeDefined();
  });
});
