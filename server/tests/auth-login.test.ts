import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readAccessToken } from '../src/services/tokens.js';

const mocks = vi.hoisted(() => ({
  findOne: vi.fn(),
  compare: vi.fn(),
  writeAuditLog: vi.fn()
}));

vi.mock('../src/models/User.js', () => ({ User: { findOne: mocks.findOne } }));
vi.mock('bcryptjs', () => ({ default: { compare: mocks.compare, hash: vi.fn() } }));
vi.mock('../src/services/audit.js', () => ({ writeAuditLog: mocks.writeAuditLog }));

import authRouter from '../src/routes/auth.js';

describe('login access tokens', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unknown schools before querying accounts', async () => {
    const app = express();
    app.use(express.json());
    app.use('/auth', authRouter);
    await request(app).post('/auth/login').send({
      schoolCode: 'OTHER', identifier: 'staff@example.org', password: 'password'
    }).expect(401);
    expect(mocks.findOne).not.toHaveBeenCalled();
  });

  it('uses the account auth version so a password-reset login is not immediately expired', async () => {
    const user = {
      id: 'user-1',
      _id: 'user-1',
      email: 'teacher@sapienza.test',
      status: 'active',
      passwordHash: 'stored-hash',
      firstName: 'Ama',
      lastName: 'Mensah',
      roleIds: [],
      authVersion: 3,
      save: vi.fn().mockResolvedValue(undefined)
    };
    mocks.findOne.mockReturnValue({ select: vi.fn().mockResolvedValue(user) });
    mocks.compare.mockResolvedValue(true);
    mocks.writeAuditLog.mockResolvedValue(undefined);

    const app = express();
    app.use(express.json());
    app.use('/auth', authRouter);
    const response = await request(app).post('/auth/login').send({
      identifier: user.email,
      password: 'new-password'
    });

    expect(response.status).toBe(200);
    expect(readAccessToken(response.body.token).authVersion).toBe(3);
  });
});
