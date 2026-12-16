type DemoAdminSeedTarget = {
  nodeEnv: string;
  allowSeed: string | undefined;
  mongoUri: string;
};

export function assertSafeDemoAdminSeedTarget({ nodeEnv, allowSeed, mongoUri }: DemoAdminSeedTarget) {
  if (nodeEnv !== 'development') {
    throw new Error('Demo administrator accounts can only be seeded when NODE_ENV=development');
  }
  if (allowSeed !== 'true') {
    throw new Error('Set ALLOW_LOCAL_DEMO_ADMIN_SEED=true to confirm local demo-account creation');
  }

  let uri: URL;
  try {
    uri = new URL(mongoUri);
  } catch {
    throw new Error('MONGODB_URI must be a valid local MongoDB connection string');
  }

  const localHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
  const databaseName = uri.pathname.split('/').filter(Boolean)[0];
  if (uri.protocol !== 'mongodb:' || !localHosts.has(uri.hostname) || !databaseName) {
    throw new Error('Demo administrator accounts can only be seeded into a named database on local MongoDB');
  }
}
