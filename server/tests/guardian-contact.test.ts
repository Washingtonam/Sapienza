import { describe, expect, it } from 'vitest';
import { guardianInput } from '../src/routes/academics.js';

describe('guardian relationship input', () => {
  const validIds = {
    studentId: '0123456789abcdef01234567',
    guardianId: 'abcdef0123456789abcdef01'
  };

  it('accepts and trims optional guardian phone numbers', () => {
    const result = guardianInput.safeParse({
      ...validIds,
      relationship: ' Parent ',
      phoneNumber: ' +234 800 123 4567 ',
      isPrimaryContact: true
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.relationship).toBe('Parent');
      expect(result.data.phoneNumber).toBe('+234 800 123 4567');
    }
  });

  it('allows email-only guardian relationships and rejects invalid phone input', () => {
    expect(guardianInput.safeParse({ ...validIds, relationship: 'Parent' }).success).toBe(true);
    expect(guardianInput.safeParse({ ...validIds, relationship: 'Parent', phoneNumber: 'x'.repeat(41) }).success).toBe(false);
  });
});
