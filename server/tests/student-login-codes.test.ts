import { describe, expect, it } from 'vitest';
import { createSchoolCodePrefix, createStudentLoginCode } from '../src/services/student-login-codes.js';

describe('student login codes', () => {
  it('derives a prefix from the school name and tagline', () => {
    expect(createSchoolCodePrefix("St. Peter's", 'Catholic Church')).toBe('SPCC');
    expect(createSchoolCodePrefix('School Name', 'Tagline')).toBe('SCH');
  });

  it('creates a school-prefixed eight-digit code', async () => {
    const code = await createStudentLoginCode(async () => false, 'SPCC', () => 12345678);
    expect(code).toBe('SPCC12345678');
  });

  it('retries collisions and stops after ten attempts', async () => {
    let checks = 0;
    const code = await createStudentLoginCode(async () => { checks += 1; return checks < 3; }, 'SPCC', () => 12345678);
    expect(code).toBe('SPCC12345678');
    expect(checks).toBe(3);

    checks = 0;
    const unavailable = await createStudentLoginCode(async () => { checks += 1; return true; }, 'SPCC', () => 12345678);
    expect(unavailable).toBeNull();
    expect(checks).toBe(10);
  });
});