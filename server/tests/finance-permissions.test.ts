import { describe, expect, it } from 'vitest';
import { getFinancePermissions, getStudentFinancePermissions } from '../../client/src/finance-permissions';

describe('finance workspace action permissions', () => {
  it('keeps finance readers read-only', () => {
    expect(getFinancePermissions(['finance:read'])).toEqual({
      canManageFinance: false,
      canCreateInvoices: false,
      canApproveInvoices: false,
      canApprovePayments: false
    });
  });

  it('grants only the finance actions explicitly assigned', () => {
    expect(getFinancePermissions(['finance:invoice:submit', 'finance:payment:approve'])).toEqual({
      canManageFinance: false,
      canCreateInvoices: true,
      canApproveInvoices: false,
      canApprovePayments: true
    });
  });

  it('keeps student fee review and payment actions unavailable in office preview', () => {
    const permissions = ['finance:invoice:approve', 'finance:payment:approve'];
    expect(getStudentFinancePermissions(permissions, ['super_admin'], true)).toEqual({
      canApproveInvoices: false,
      canApprovePayments: false,
      canRecordProfilePayment: false
    });
    expect(getStudentFinancePermissions(permissions, ['bursar'], false)).toEqual({
      canApproveInvoices: true,
      canApprovePayments: true,
      canRecordProfilePayment: false
    });
  });
});
