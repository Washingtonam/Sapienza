// The existing database belongs exclusively to the original school.
// Never select a MongoDB database from a client-supplied school code.
export const originalSchool = Object.freeze({ id: 'school-0001', code: 'STP001' });

export function resolveSchool(code?: string) {
  const normalized = code?.trim().toUpperCase();
  // Existing clients and accounts can omit the code during rollout.
  return !normalized || normalized === originalSchool.code ? originalSchool : null;
}
