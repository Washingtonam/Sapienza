export const MAX_STUDENT_PHOTO_BYTES = 5 * 1024 * 1024;
const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function studentPhotoValidationMessage(type: string, size: number) {
  if (!allowedMimeTypes.has(type)) return 'Choose a JPEG, PNG, or WebP image';
  if (size <= 0) return 'The selected photo is empty';
  if (size > MAX_STUDENT_PHOTO_BYTES) return 'Student photos must be 5 MB or smaller';
  return undefined;
}
