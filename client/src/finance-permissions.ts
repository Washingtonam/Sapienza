export type FinancePermissions = {
  canManageFinance: boolean;
  canCreateInvoices: boolean;
  canApproveInvoices: boolean;
  canApprovePayments: boolean;
};

export function getFinancePermissions(permissions: readonly string[]): FinancePermissions {
  const permissionSet = new Set(permissions);
  const canManageFinance = permissionSet.has('finance:manage');
  return {
    canManageFinance,
    canCreateInvoices: canManageFinance || permissionSet.has('finance:invoice:submit'),
    canApproveInvoices: permissionSet.has('finance:invoice:approve'),
    canApprovePayments: permissionSet.has('finance:payment:approve')
  };
}

export function getStudentFinancePermissions(permissions: readonly string[], roleNames: readonly string[], officeMode: boolean) {
  const financePermissions = getFinancePermissions(permissions);
  return {
    canApproveInvoices: !officeMode && financePermissions.canApproveInvoices,
    canApprovePayments: !officeMode && financePermissions.canApprovePayments,
    canRecordProfilePayment: !officeMode && roleNames.includes('super_admin')
  };
}
