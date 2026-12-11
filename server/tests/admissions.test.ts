import { describe, expect, it } from 'vitest';
import { admissionsInquiryInput } from '../src/routes/admissions.js';

describe('admissions inquiry input', () => {
  const base = {
    parentName: 'Ada Parent',
    yearOfEntry: 'Primary 1',
    message: 'Please share the admissions process and important dates.'
  };

  it('accepts an inquiry with a phone contact and no child biodata', () => {
    const result = admissionsInquiryInput.safeParse({ ...base, phone: '+234 800 000 0000' });
    expect(result.success).toBe(true);
    expect(admissionsInquiryInput.safeParse({ ...base, email: 'parent@example.com', childName: 'Child' }).success).toBe(false);
  });

  it('requires at least one usable reply contact', () => {
    expect(admissionsInquiryInput.safeParse(base).success).toBe(false);
    expect(admissionsInquiryInput.safeParse({ ...base, email: '', phone: '   ' }).success).toBe(false);
  });

  it('rejects invalid email addresses and oversized messages', () => {
    expect(admissionsInquiryInput.safeParse({ ...base, email: 'not-an-email' }).success).toBe(false);
    expect(admissionsInquiryInput.safeParse({ ...base, email: 'parent@example.com', message: 'x'.repeat(2001) }).success).toBe(false);
  });
});
