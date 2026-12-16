import { describe, expect, it } from 'vitest';
import { assertSafeDemoAdminSeedTarget } from '../src/scripts/demo-admin-seed-guard.js';

const localDevelopmentTarget = {
  nodeEnv: 'development',
  allowSeed: 'true',
  mongoUri: 'mongodb://127.0.0.1:27017/sapienza'
};

describe('demo administrator seed guard', () => {
  it('allows an explicitly confirmed development database on loopback', () => {
    expect(() => assertSafeDemoAdminSeedTarget(localDevelopmentTarget)).not.toThrow();
  });

  it('rejects non-development environments and missing confirmation', () => {
    expect(() => assertSafeDemoAdminSeedTarget({ ...localDevelopmentTarget, nodeEnv: 'production' })).toThrow(/NODE_ENV=development/);
    expect(() => assertSafeDemoAdminSeedTarget({ ...localDevelopmentTarget, allowSeed: undefined })).toThrow(/ALLOW_LOCAL_DEMO_ADMIN_SEED/);
  });

  it('rejects remote hosts and unnamed databases', () => {
    expect(() => assertSafeDemoAdminSeedTarget({ ...localDevelopmentTarget, mongoUri: 'mongodb://example.com:27017/sapienza' })).toThrow(/local MongoDB/);
    expect(() => assertSafeDemoAdminSeedTarget({ ...localDevelopmentTarget, mongoUri: 'mongodb://localhost:27017' })).toThrow(/named database/);
  });
});
