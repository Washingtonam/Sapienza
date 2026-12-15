import { describe, expect, it } from 'vitest';
import { hasVerifiedAlumniProfile, isPublicAlumniProfile } from '../src/services/alumni-access.js';

describe('verified alumni access', () => {
  const profile = { graduationYear: 2025, visibility: 'public' as const };

  it('requires an administrator-verified graduate and a matching alumni profile year', () => {
    expect(hasVerifiedAlumniProfile({ enrollmentStatus: 'active', graduationYear: 2025 }, profile)).toBe(false);
    expect(hasVerifiedAlumniProfile({ enrollmentStatus: 'graduated', graduationYear: 2024 }, profile)).toBe(false);
    expect(hasVerifiedAlumniProfile({ enrollmentStatus: 'graduated', graduationYear: 2025 }, profile)).toBe(true);
  });

  it('only treats explicitly public verified profiles as public alumni', () => {
    expect(isPublicAlumniProfile({ enrollmentStatus: 'graduated', graduationYear: 2025 }, profile)).toBe(true);
    expect(isPublicAlumniProfile({ enrollmentStatus: 'graduated', graduationYear: 2025 }, { ...profile, visibility: 'members' })).toBe(false);
    expect(isPublicAlumniProfile({ enrollmentStatus: 'active', graduationYear: 2025 }, profile)).toBe(false);
  });
});
