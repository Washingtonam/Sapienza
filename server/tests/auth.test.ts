import { describe, expect, it } from 'vitest';
import { createAccessToken, readAccessToken } from '../src/services/tokens.js';
import { hasAnyEffectivePermission, hasEffectivePermission, isReadOnlyOfficeModeMethod, mayAccessWhilePasswordChangeRequired, mayPreviewOffice } from '../src/middleware/auth.js';
import { isInitialAdminSetupKeyValid } from '../src/routes/auth.js';

describe('access tokens', () => {
  it('round-trips the identity and role references', () => {
    const token = createAccessToken({ id: 'user-1', email: 'admin@sapienza.test', roleIds: [] });
    expect(readAccessToken(token)).toMatchObject({ id: 'user-1', email: 'admin@sapienza.test', roleIds: [], authVersion: 0 });
  });

  it('preserves the account authorization version in access tokens', () => {
    const token = createAccessToken({ id: 'user-1', email: 'admin@sapienza.test', roleIds: [], authVersion: 4 });
    expect(readAccessToken(token).authVersion).toBe(4);
  });

  it('rejects a tampered token', () => {
    expect(() => readAccessToken('tampered-token')).toThrow();
  });

  it('requires a configured, exact initial administrator setup key', () => {
    expect(isInitialAdminSetupKeyValid('setup-key-value', 'setup-key-value')).toBe(true);
    expect(isInitialAdminSetupKeyValid('setup-key-value', 'another-setup-key')).toBe(false);
    expect(isInitialAdminSetupKeyValid('setup-key-value', undefined)).toBe(false);
  });

  it('only allows identity lookup and password change while a temporary password is active', () => {
    expect(mayAccessWhilePasswordChangeRequired('/me')).toBe(true);
    expect(mayAccessWhilePasswordChangeRequired('/password')).toBe(true);
    expect(mayAccessWhilePasswordChangeRequired('/users')).toBe(false);
    expect(mayAccessWhilePasswordChangeRequired('/password/reset')).toBe(false);
  });

  it('limits office previews to privileged accounts and blocks super-admin elevation', () => {
    expect(mayPreviewOffice(['admin'], 'teacher')).toBe(true);
    expect(mayPreviewOffice(['bursar'], 'super_admin')).toBe(false);
    expect(mayPreviewOffice(['super_admin'], 'teacher')).toBe(true);
    expect(mayPreviewOffice(['teacher'], 'bursar')).toBe(false);
  });

  it('allows only read-only HTTP methods during office previews', () => {
    expect(isReadOnlyOfficeModeMethod('GET')).toBe(true);
    expect(isReadOnlyOfficeModeMethod('HEAD')).toBe(true);
    expect(isReadOnlyOfficeModeMethod('POST')).toBe(false);
    expect(isReadOnlyOfficeModeMethod('POST', '/api/help/chat')).toBe(true);
    expect(isReadOnlyOfficeModeMethod('POST', '/api/records/attendance')).toBe(false);
    expect(isReadOnlyOfficeModeMethod('PATCH')).toBe(false);
  });

  it('requires both the selected office role and the acting account to have a permission', () => {
    expect(hasEffectivePermission(['finance:invoice:submit'], 'finance:invoice:submit', ['finance:read'])).toBe(false);
    expect(hasEffectivePermission(['finance:invoice:submit'], 'finance:invoice:submit', ['finance:invoice:submit'])).toBe(true);
    expect(hasEffectivePermission(['finance:invoice:submit'], 'finance:manage', ['finance:manage'])).toBe(false);
  });

  it('allows any explicitly granted permission while respecting the office-mode ceiling', () => {
    expect(hasAnyEffectivePermission(['inventory:manage'], ['inventory:read', 'inventory:manage'])).toBe(true);
    expect(hasAnyEffectivePermission(['inventory:manage'], ['inventory:read', 'inventory:manage'], ['inventory:read'])).toBe(false);
    expect(hasAnyEffectivePermission(['inventory:read'], ['inventory:read', 'inventory:manage'], ['inventory:read'])).toBe(true);
  });
});
