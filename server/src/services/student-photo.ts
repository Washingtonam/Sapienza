export const MAX_STUDENT_PHOTO_BYTES = 5 * 1024 * 1024;
const allowedFormats = new Set(['jpg', 'jpeg', 'png', 'webp']);

export type CloudinaryStudentPhoto = {
  public_id: string;
  secure_url: string;
  bytes: number;
  format: string;
};

export function isValidStudentPhotoResource(input: { url: string; publicId: string }, asset: CloudinaryStudentPhoto, cloudName: string) {
  let url: URL;
  let decodedPath: string;
  try {
    url = new URL(input.url);
    decodedPath = decodeURIComponent(url.pathname);
  } catch {
    return false;
  }
  return asset.public_id === input.publicId
    && asset.secure_url === input.url
    && asset.bytes > 0
    && asset.bytes <= MAX_STUDENT_PHOTO_BYTES
    && allowedFormats.has(asset.format.toLowerCase())
    && input.publicId.startsWith('sapienza-school/student-photos/')
    && url.protocol === 'https:'
    && url.hostname === 'res.cloudinary.com'
    && url.pathname.startsWith(`/${cloudName}/image/upload/`)
    && decodedPath.includes(`/${input.publicId}.`);
}
