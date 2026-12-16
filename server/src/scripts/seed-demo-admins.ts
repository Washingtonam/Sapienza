import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { connectDatabase } from '../config/database.js';
import { Role, defaultPermissions } from '../models/Role.js';
import { User } from '../models/User.js';
import { assertSafeDemoAdminSeedTarget } from './demo-admin-seed-guard.js';

const demoAccounts = [
  { roleName: 'admin', email: 'demo-admin@sapienza.test', firstName: 'Demo', lastName: 'Admin' },
  { roleName: 'super_admin', email: 'demo-superadmin@sapienza.test', firstName: 'Demo', lastName: 'Super Admin' }
] as const;

async function getOrCreateRole(roleName: typeof demoAccounts[number]['roleName']) {
  const existingRole = await Role.findOne({ name: roleName });
  if (existingRole) return existingRole;
  return Role.create({ name: roleName, permissions: defaultPermissions[roleName] });
}

async function seedDemoAdmins() {
  assertSafeDemoAdminSeedTarget({
    nodeEnv: env.NODE_ENV,
    allowSeed: process.env.ALLOW_LOCAL_DEMO_ADMIN_SEED,
    mongoUri: env.MONGODB_URI
  });

  await connectDatabase();
  try {
    const existingUsers = await User.find({ email: { $in: demoAccounts.map((account) => account.email) } })
      .select('email')
      .lean();
    if (existingUsers.length) {
      throw new Error(`Refusing to overwrite existing demo account(s): ${existingUsers.map((user) => user.email).join(', ')}`);
    }

    const roles = await Promise.all(demoAccounts.map((account) => getOrCreateRole(account.roleName)));
    const credentials = demoAccounts.map((account) => ({
      ...account,
      password: randomBytes(24).toString('base64url')
    }));
    const users = await Promise.all(credentials.map(async (account, index) => ({
      email: account.email,
      firstName: account.firstName,
      lastName: account.lastName,
      passwordHash: await bcrypt.hash(account.password, 12),
      roleIds: [roles[index]._id]
    })));

    await User.insertMany(users);
    console.log('Created local demo accounts. Copy these passwords now; they cannot be retrieved later:');
    for (const account of credentials) {
      console.log(`${account.roleName}\t${account.email}\t${account.password}`);
    }
  } finally {
    await mongoose.disconnect();
  }
}

seedDemoAdmins().catch((error: unknown) => {
  console.error('Demo administrator seeding failed:', error);
  process.exitCode = 1;
});
