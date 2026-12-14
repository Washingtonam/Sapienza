import { describe, expect, it } from 'vitest';
import { adminSearchScopes, escapeSearchTerm } from '../src/services/admin-search.js';

describe('admin search permissions', () => {
  it('limits student and class search to administrators with academic read access', () => {
    expect(adminSearchScopes([{ name: 'admin', permissions: ['academics:read', 'users:read'] }]))
      .toEqual({ students: true, classes: true, staff: true });
    expect(adminSearchScopes([{ name: 'admin', permissions: ['users:read'] }]))
      .toEqual({ students: false, classes: false, staff: true });
    expect(adminSearchScopes([{ name: 'teacher', permissions: ['academics:read', 'users:read'] }]))
      .toEqual({ students: false, classes: false, staff: false });
  });

  it('applies the office-preview permission ceiling', () => {
    expect(adminSearchScopes(
      [{ name: 'super_admin', permissions: ['academics:read', 'users:read'] }],
      ['users:read']
    )).toEqual({ students: false, classes: false, staff: true });
  });
});

describe('admin search query escaping', () => {
  it('treats search text as a literal substring rather than a regular expression', () => {
    const expression = new RegExp(escapeSearchTerm('JSS 1 (Blue)+'), 'i');
    expect(expression.test('JSS 1 (Blue)+')).toBe(true);
    expect(expression.test('JSS 1 Blueeeee')).toBe(false);
  });
});
