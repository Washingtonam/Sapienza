import type { Permission } from '../types/auth.js';
import { z } from 'zod';

type FinanceRolePermissions = { permissions: readonly string[] };
type InvoiceOptionsScope = 'all' | 'assigned' | 'none';

const paymentStudentFilterSchema = z.object({
  studentId: z.string().regex(/^[a-f\d]{24}$/i).optional()
});

export function financePaymentStudentFilter(studentId: unknown) {
  const parsed = paymentStudentFilterSchema.parse({ studentId });
  return parsed.studentId ? { studentId: parsed.studentId } : {};
}

export function invoiceOptionsScope(roles: readonly FinanceRolePermissions[], permissionCeiling?: readonly Permission[]): InvoiceOptionsScope {
  const hasPermission = (permission: Permission) =>
    roles.some((role) => role.permissions.includes(permission))
    && (!permissionCeiling || permissionCeiling.includes(permission));

  if (hasPermission('finance:read') || hasPermission('finance:manage')) return 'all';
  if (hasPermission('finance:invoice:submit')) return 'assigned';
  return 'none';
}

export function canAccessInvoiceOptions(roles: readonly FinanceRolePermissions[], permissionCeiling?: readonly Permission[]) {
  return invoiceOptionsScope(roles, permissionCeiling) !== 'none';
}
