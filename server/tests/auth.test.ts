import { describe, expect, it } from 'vitest';
import { createAccessToken, readAccessToken } from '../src/services/tokens.js';
import { mayAccessWhilePasswordChangeRequired } from '../src/middleware/auth.js';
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
});
