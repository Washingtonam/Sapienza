import { describe, expect, it } from 'vitest';
import { canAccessInvoiceOptions, invoiceOptionsScope } from '../src/services/finance-access.js';

describe('finance invoice option access', () => {
  it('allows finance readers and managers to see school-wide options', () => {
    expect(invoiceOptionsScope([{ permissions: ['finance:read'] }])).toBe('all');
    expect(invoiceOptionsScope([{ permissions: ['finance:manage'] }])).toBe('all');
  });

  it('limits invoice submitters to assigned classes', () => {
    const roles = [{ permissions: ['finance:invoice:submit'] }];
    expect(canAccessInvoiceOptions(roles)).toBe(true);
    expect(invoiceOptionsScope(roles)).toBe('assigned');
  });

  it('rejects callers without effective finance access, including office-preview permission ceilings', () => {
    expect(canAccessInvoiceOptions([{ permissions: ['users:read'] }])).toBe(false);
    expect(canAccessInvoiceOptions([{ permissions: ['finance:invoice:submit'] }], ['finance:read'])).toBe(false);
    expect(invoiceOptionsScope([{ permissions: ['finance:read'] }], ['finance:invoice:submit'])).toBe('none');
  });
});
