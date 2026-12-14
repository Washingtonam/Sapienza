import { describe, expect, it } from 'vitest';
import { getFinancePermissions } from '../../client/src/finance-permissions';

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
});
