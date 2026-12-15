type StudentGraduation = { enrollmentStatus?: string; graduationYear?: number | null };
type VerifiedAlumniProfile = { graduationYear: number; visibility: 'public' | 'members' };

export function hasVerifiedAlumniProfile(student: StudentGraduation | null | undefined, profile: VerifiedAlumniProfile | null | undefined) {
  return Boolean(student?.enrollmentStatus === 'graduated' && student.graduationYear && profile && profile.graduationYear === student.graduationYear);
}

export function isPublicAlumniProfile(student: StudentGraduation | null | undefined, profile: VerifiedAlumniProfile | null | undefined) {
  return hasVerifiedAlumniProfile(student, profile) && profile?.visibility === 'public';
}
