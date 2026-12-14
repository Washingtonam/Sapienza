import { z } from 'zod';

export type StudentDirectoryQuery = {
  classId?: string;
  studentId?: string;
  q?: string;
  page: number;
  limit: number;
};

const studentDirectoryQuerySchema = z.object({
  classId: z.string().regex(/^[\da-f]{24}$/i).optional(),
  studentId: z.string().regex(/^[\da-f]{24}$/i).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(50)
});

export function parseStudentDirectoryQuery(input: Record<string, unknown>): StudentDirectoryQuery {
  const parsed = studentDirectoryQuerySchema.parse(input);
  return {
    ...(parsed.classId ? { classId: parsed.classId } : {}),
    ...(parsed.studentId ? { studentId: parsed.studentId } : {}),
    ...(parsed.q ? { q: parsed.q } : {}),
    page: parsed.page,
    limit: parsed.limit
  };
}

export function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function intersectStudentIds(scopes: Array<readonly string[] | undefined>) {
  const constrainedScopes = scopes.filter((scope): scope is readonly string[] => scope !== undefined);
  if (!constrainedScopes.length) return undefined;
  const [first, ...rest] = constrainedScopes;
  return [...new Set(first)].filter((studentId) => rest.every((scope) => scope.includes(studentId)));
}
