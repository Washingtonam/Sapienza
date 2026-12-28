import { it, expect } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { app } from '../src/app.js';
import { createAccessToken } from '../src/services/tokens.js';

it.skipIf(!process.env.RECORD_TEST_PORT)(
  'protects school roles, rejects stale edits and expires changed sessions',
  async () => {
    const id = () => new Types.ObjectId();
    await mongoose.connect(
      'mongodb://127.0.0.1:' +
        Number(process.env.RECORD_TEST_PORT) +
        '/access_' +
        id() +
        '?directConnection=true',
    );
    try {
      const users = mongoose.model('User').collection,
        roles = mongoose.model('Role').collection;
      const admin = id(),
        owner = id(),
        staff = id(),
        viewer = id();
      const all = [admin, owner, staff, viewer];
      await roles.insertMany(
        all.map((_id, i) => ({
          _id,
          name: ['admin', 'super_admin', 'secretary', 'bursar'][i],
          permissions:
            i === 3 ? ['users:manage'] : ['users:manage', 'roles:manage'],
        })),
      );
      await users.insertMany(
        all.map((_id) => ({ _id, email: String(_id) + '@example.org', roleIds: [_id], status: 'active' })),
      );
      const auth = (actor: Types.ObjectId) =>
        'Bearer ' +
        createAccessToken({
          id: String(actor),
          email: 'test@example.org',
          roleIds: [],
        });
      const patch = (
        actor: Types.ObjectId,
        target: Types.ObjectId,
        next: Types.ObjectId,
        old = target,
      ) =>
        request(app)
          .patch('/api/admin/users/' + target + '/roles')
          .set('Authorization', auth(actor))
          .send({ roleIds: [next], expectedRoleIds: [old] });
      await patch(viewer, staff, viewer).expect(403);
      await patch(owner, owner, staff).expect(403);
      await patch(admin, owner, staff).expect(403);
      await patch(admin, staff, admin).expect(403);
      await patch(admin, staff, viewer).expect(200);
      await patch(admin, staff, staff).expect(409);
      await patch(admin, staff, viewer, viewer).expect(200);
      expect((await users.findOne({ _id: staff }))?.authVersion).toBe(1);
      await request(app)
        .get('/api/admin/roles')
        .set('Authorization', auth(staff))
        .expect(401);
      await patch(owner, staff, admin, viewer).expect(200);
      expect(
        await mongoose
          .model('AuditLog')
          .collection.countDocuments({ action: 'user.roles_updated' }),
      ).toBe(2);
    } finally {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
