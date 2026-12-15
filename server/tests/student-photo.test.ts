import { describe, expect, it } from 'vitest';
import { studentPhotoValidationMessage } from '../../client/src/student-photo';
import { isValidStudentPhotoResource, MAX_STUDENT_PHOTO_BYTES } from '../src/services/student-photo.js';

describe('student photo validation and access metadata', () => {
  it('accepts supported small image types and rejects invalid types, empty files, and oversized photos', () => {
    expect(studentPhotoValidationMessage('image/jpeg', 1024)).toBeUndefined();
    expect(studentPhotoValidationMessage('image/png', 1024)).toBeUndefined();
    expect(studentPhotoValidationMessage('image/webp', 1024)).toBeUndefined();
    expect(studentPhotoValidationMessage('image/svg+xml', 1024)).toContain('JPEG, PNG, or WebP');
    expect(studentPhotoValidationMessage('image/jpeg', 0)).toContain('empty');
    expect(studentPhotoValidationMessage('image/jpeg', MAX_STUDENT_PHOTO_BYTES + 1)).toContain('5 MB');
  });

  it('accepts only a verified Cloudinary asset in the student photo folder under the size limit', () => {
    const input = {
      publicId: 'sapienza-school/student-photos/student-1',
      url: 'https://res.cloudinary.com/school/image/upload/v123/sapienza-school/student-photos/student-1.jpg'
    };
    const asset = { public_id: input.publicId, secure_url: input.url, bytes: 1024, format: 'jpg' };
    expect(isValidStudentPhotoResource(input, asset, 'school')).toBe(true);
    expect(isValidStudentPhotoResource(input, { ...asset, bytes: MAX_STUDENT_PHOTO_BYTES + 1 }, 'school')).toBe(false);
    expect(isValidStudentPhotoResource(input, { ...asset, format: 'svg' }, 'school')).toBe(false);
    expect(isValidStudentPhotoResource(input, { ...asset, public_id: 'other/photo' }, 'school')).toBe(false);
  });
});
