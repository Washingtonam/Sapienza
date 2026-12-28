import { describe, it, expect } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { app } from '../src/app.js';
import { startDirectory } from '../src/services/directory.js';
import { schools, withSchool, schoolConnection } from '../src/config/school.js';

describe.skipIf(!process.env.RECORD_TEST_PORT)(
  'Platform school lifecycle',
  () => {
    it('provisions an isolated school and permanently invalidates suspended sessions', async () => {
      const db = 'owner_test_' + new Types.ObjectId();
      let key = 'b'.repeat(64);
      const previous = process.env.SMS_OWNER_KEY;
      const fixed = process.env.SMS_SCHOOLS;
      process.env.SMS_SCHOOLS = '[]';
      process.env.SMS_OWNER_KEY = key;
      const data = {
        name: 'Test School',
        code: 'DEMO03',
        email: 'staff@example.org',
        password: 'temporary-test-password',
        firstName: 'Test',
        lastName: 'Admin',
      };
      const owner = (action: string) =>
        request(app)
          .post('/api/platform/' + action)
          .set('Authorization', 'Bearer ' + key);
      const login = () =>
        request(app).post('/api/auth/login').send({
          schoolCode: data.code,
          identifier: data.email,
          password: data.password,
        });
      const me = (token: string) =>
        request(app)
          .get('/api/auth/me')
          .set('Authorization', 'Bearer ' + token);
      let created: mongoose.Connection | undefined;
      try {
        await mongoose.connect(
          'mongodb://127.0.0.1:' +
            Number(process.env.RECORD_TEST_PORT) +
            '/' +
            db +
            '?directConnection=true',
        );
        await startDirectory();
        key = (
          await request(app)
            .post('/api/platform/access/setup')
            .send({
              email: 'owner@example.org',
              password: 'different-test-password',
              proof: key,
            })
            .expect(200)
        ).body.token;
        await request(app).post('/api/platform/schools').send(data).expect(401);
        await owner('schools')
          .send({ ...data, code: 'STP001' })
          .expect(409);
        await owner('schools')
          .send({ ...data, password: 'short' })
          .expect(400);
        await owner('schools').send(data).expect(201);
        const onboarding = () => owner('onboarding').send({ code: data.code });
        const initial = (await onboarding().expect(200)).body;
        expect(initial.code).toBe(data.code);
        expect(Object.values(initial.done).filter(Boolean)).toHaveLength(0);
        expect(Object.keys(initial).sort()).toEqual(['code', 'done', 'year']);
        await owner('onboarding').send({ code: 'UNKNOWN' }).expect(404);
        created = withSchool(schools()[1].id, schoolConnection);
        await owner('schools').send(data).expect(409);
        await startDirectory();
        const session = await login().expect(200);
        const user = (await me(session.body.token).expect(200)).body.user;
        expect(user.mustChangePassword).toBe(true);
        expect(user.roles[0].name).toBe('super_admin');
        const changed = await request(app)
          .put('/api/auth/password')
          .set('Authorization', 'Bearer ' + session.body.token)
          .send({
            currentPassword: data.password,
            newPassword: 'personal-test-password',
          })
          .expect(200);
        await login().expect(401);
        data.password = 'personal-test-password';
        const token = changed.body.token;
        expect((await me(token).expect(200)).body.user.mustChangePassword).toBe(
          false,
        );
        await request(app)
          .post('/api/platform/onboarding')
          .set('Authorization', 'Bearer ' + token)
          .send({ code: data.code })
          .expect(401);
        const guide = await request(app)
          .get('/api/admin/setup')
          .set('Authorization', 'Bearer ' + token)
          .expect(200);
        expect(guide.body.profile.schoolName).toBe(data.name);
        expect(guide.body.done.account).toBe(true);
        expect((await onboarding().expect(200)).body.done).toEqual(
          guide.body.done,
        );
        await request(app)
          .put('/api/admin/setup/profile')
          .set('Authorization', 'Bearer ' + token)
          .send({
            schoolName: data.name,
            tagline: 'Discover',
            schoolType: 'Primary',
            contactEmail: 'office@example.org',
            contactPhone: '08012345678',
            address: 'Lagos',
          })
          .expect(200);
        expect((await onboarding().expect(200)).body.done.profile).toBe(true);
        const status = (active: boolean) =>
          owner('status').send({ code: data.code, active }).expect(200);
        await owner('status')
          .send({ code: 'STP001', active: false })
          .expect(409);
        await status(false);
        await onboarding().expect(404);
        await login().expect(401);
        await me(token).expect(401);
        expect(
          (await owner('overview').expect(200)).body.schools[1].active,
        ).toBe(false);
        await status(true);
        await me(token).expect(401);
        await login().expect(200);
      } finally {
        if (created?.name.startsWith('sms_')) await created.dropDatabase();
        if (mongoose.connection.name === db)
          await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
        if (previous === undefined) delete process.env.SMS_OWNER_KEY;
        else process.env.SMS_OWNER_KEY = previous;
        if (fixed === undefined) delete process.env.SMS_SCHOOLS;
        else process.env.SMS_SCHOOLS = fixed;
      }
    }, 60000);
  },
);
