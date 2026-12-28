import { it, expect } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { app } from '../src/app.js';
import { createAccessToken } from '../src/services/tokens.js';

it.skipIf(!process.env.RECORD_TEST_PORT)(
  'searches school activity across pages without disclosing raw snapshots',
  async () => {
    const id = () => new Types.ObjectId(),
      actor = id(),
      role = id();
    await mongoose.connect(
      'mongodb://127.0.0.1:' +
        Number(process.env.RECORD_TEST_PORT) +
        '/audit_' +
        id() +
        '?directConnection=true',
    );
    try {
      const col = (name: string) => mongoose.model(name).collection;
      await col('User').insertOne({
        _id: actor,
        firstName: 'Jane',
        lastName: 'Demo',
        roleIds: [role],
        status: 'active',
      });
      await col('Role').insertOne({
        _id: role,
        name: 'admin',
        permissions: [],
      });
      const auth =
        'Bearer ' +
        createAccessToken({
          id: String(actor),
          email: 'test@example.org',
          roleIds: [],
        });
      const get = (query = {}) =>
        request(app)
          .get('/api/admin/audit-logs')
          .set('Authorization', auth)
          .query(query);
      await get().expect(403);
      await col('Role').updateOne(
        { _id: role },
        { $set: { permissions: ['audit:read'] } },
      );
      const row = {
        actorId: actor,
        createdAt: new Date('2025-01-01'),
        entityType: 'User',
        entityId: 'target',
        action: 'user.roles_updated',
        before: { roles: ['teacher'], secret: 'private' },
        after: { roles: ['bursar'] },
        ipAddress: 'private',
      };
      await col('AuditLog').insertMany(
        Array.from({ length: 101 }, () => ({ ...row })),
      );
      await col('AuditLog').insertOne({
        ...row,
        createdAt: new Date('2024-01-01'),
        action: 'old.event',
      });
      const query = {
        search: 'jane demo',
        action: row.action,
        from: '2025-01-01T00:00:00.000Z',
      };
      const first = await get(query).expect(200);
      expect(first.body.logs).toHaveLength(100);
      expect(first.text).not.toContain('private');
      expect(first.body.logs[0]).toMatchObject({
        previous: 'teacher',
        current: 'bursar',
      });
      const second = await get({
        ...query,
        cursor: first.body.nextCursor,
      }).expect(200);
      expect(second.body.logs).toHaveLength(1);
      expect(first.body.logs.map((x: any) => x._id)).not.toContain(
        second.body.logs[0]._id,
      );
      expect(
        (await get({ entityId: 'target', until: query.from })).body.logs,
      ).toHaveLength(1);
      expect((await get({ search: 'old.event' })).body.logs).toHaveLength(1);
      expect((await get({ search: '.*' })).body.logs).toHaveLength(0);
    } finally {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
