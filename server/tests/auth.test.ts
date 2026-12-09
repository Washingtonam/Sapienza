import { describe, expect, it } from 'vitest';
import { createAccessToken, readAccessToken } from '../src/services/tokens.js';
import { isInitialAdminSetupKeyValid } from '../src/routes/auth.js';

describe('access tokens', () => {
  it('round-trips the identity and role references', () => {
    const token = createAccessToken({ id: 'user-1', email: 'admin@sapienza.test', roleIds: [] });
    expect(readAccessToken(token)).toMatchObject({ id: 'user-1', email: 'admin@sapienza.test', roleIds: [] });
  });

  it('rejects a tampered token', () => {
    expect(() => readAccessToken('tampered-token')).toThrow();
  });

  it('requires a configured, exact initial administrator setup key', () => {
    expect(isInitialAdminSetupKeyValid('setup-key-value', 'setup-key-value')).toBe(true);
    expect(isInitialAdminSetupKeyValid('setup-key-value', 'another-setup-key')).toBe(false);
    expect(isInitialAdminSetupKeyValid('setup-key-value', undefined)).toBe(false);
  });
});
