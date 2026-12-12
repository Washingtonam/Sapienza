import { describe, expect, it } from 'vitest';
import { decryptStaffNin, encryptStaffNin } from '../src/services/staff-national-id.js';

describe('staff NIN encryption', () => {
  it('encrypts the identifier and decrypts it only with the same key', () => {
    const key = 'f'.repeat(64);
    const encrypted = encryptStaffNin('12345678901', key);

    expect(encrypted).not.toContain('12345678901');
    expect(decryptStaffNin(encrypted, key)).toBe('12345678901');
    expect(() => decryptStaffNin(encrypted, 'a'.repeat(64))).toThrow();
  });
});
