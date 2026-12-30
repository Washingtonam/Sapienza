export function publicationMode(
  admin: boolean,
  heads: string[],
  actor: string,
  editor?: string | null,
) {
  return heads.some((id) => id !== actor && id !== editor)
    ? 'head'
    : admin
      ? 'direct'
      : 'admin';
}
export function mayReview(
  admin: boolean,
  heads: string[],
  actor: string,
  author: string,
  editor?: string | null,
) {
  if (actor === author || actor === editor) return false;
  const eligible = heads.filter((id) => id !== author && id !== editor);
  return eligible.length ? eligible.includes(actor) : admin;
}
