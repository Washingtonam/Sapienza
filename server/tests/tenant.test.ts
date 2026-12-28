import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import mongoose, { Types } from 'mongoose';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { app } from '../src/app.js';
import {
  configureSchools,
  schools,
  withSchool,
  schoolConnection,
} from '../src/config/school.js';
import { User } from '../src/models/User.js';
import { Role } from '../src/models/Role.js';

describe.skipIf(!process.env.RECORD_TEST_PORT)(
  'school databases on a disposable replica set',
  () => {
    const db = 'sms_' + new Types.ObjectId();
    const second = {
      id: 'school-0002',
      code: 'ABC002',
      database: db + '_b',
      active: true,
    };
    const uid = new Types.ObjectId();
    const identifier = 'admin@example.org';
    const login = (schoolCode: string, password: string) =>
      request(app)
        .post('/api/auth/login')
        .send({ identifier, schoolCode, password });
    beforeAll(async () => {
      await mongoose.connect(
        'mongodb://127.0.0.1:' +
          Number(process.env.RECORD_TEST_PORT) +
          '/' +
          db +
          '?directConnection=true',
      );
      configureSchools(JSON.stringify([second]));
      await Promise.all(
        schools().map((s) =>
          withSchool(s.id, async () => {
            const role = await Role.create({
              name: 'super_admin',
              permissions: ['users:manage','content:manage','media:manage'],
            });
            await new User({
              _id: uid,
              email: identifier,
              firstName: s.code,
              lastName: 'Example',
              roleIds: [role._id],
              passwordHash: await bcrypt.hash('pw-' + s.code, 4),
            }).save();
            await schoolConnection()
              .db!.collection('schoolRecoveryBatches')
              .insertOne({ marker: s.code });
          }),
        ),
      );
    }, 60000);
    afterAll(async () => {
      for (const s of schools())
        await withSchool(s.id, async () => {
          const c = schoolConnection();
          if ([db, second.database].includes(c.name)) await c.dropDatabase();
        });
      await mongoose.disconnect();
    });
    it('refuses missing scope, duplicate databases and unknown or missing codes', async () => {
      expect(() => User.find()).toThrow('Missing school');
      expect(() =>
        configureSchools(JSON.stringify([{ ...second, database: db }])),
      ).toThrow('Duplicate');
      await login('', 'pw-STP001').expect(401);
      await login('UNKNOWN', 'pw-STP001').expect(401);
      await login(second.code, 'pw-STP001').expect(401);
    });
    it('limits platform totals to a separate owner key', async () => {
      const key = 'a'.repeat(64);
      const previous = process.env.SMS_OWNER_KEY;
      try {
        process.env.SMS_OWNER_KEY = key;
        const overview = (token: string) =>
          request(app)
            .post('/api/platform/overview')
            .set('Authorization', 'Bearer ' + token);
        const admin = await login('STP001', 'pw-STP001').expect(200);
        await overview(admin.body.token).expect(401);
        const data = await overview(
          (
            await request(app)
              .post('/api/platform/access/setup')
              .send({
                email: 'owner@example.org',
                password: 'different-test-password',
                proof: key,
              })
              .expect(200)
          ).body.token,
        ).expect(200);
        expect(data.body.schools).toEqual(
          schools().map((s) => ({
            code: s.code,
            name: s.code,
            students: 0,
            staff: 0,
          })),
        );
      } finally {
        if (previous === undefined) delete process.env.SMS_OWNER_KEY;
        else process.env.SMS_OWNER_KEY = previous;
      }
    });
    it('keeps identical IDs and emails separate across login, population, raw collections and writes', async () => {
      await Promise.all(
        schools().map(async (s) => {
          const result = await login(s.code, 'pw-' + s.code).expect(200);
          const auth = 'Bearer ' + result.body.token;
          const me = () =>
            request(app).get('/api/auth/me').set('Authorization', auth);
          const profile = await me().expect(200);
          expect(profile.body.user.firstName).toBe(s.code);
          expect(profile.body.user.roles[0].name).toBe('super_admin');
          await me()
            .set(
              'x-school-code',
              s.code === second.code ? 'STP001' : second.code,
            )
            .expect(403);
          const data = await request(app)
            .get('/api/admin/data-management')
            .set('Authorization', auth)
            .expect(200);
          expect(
            data.body.batches.map((b: { marker: string }) => b.marker),
          ).toEqual([s.code]);
          await withSchool(s.id, async () => {
            await schoolConnection().transaction(async (session) => {
              await User.updateOne(
                { _id: uid },
                { lastName: s.code },
                { session },
              );
            });
          });
        }),
      );
      for (const s of schools())
        await withSchool(s.id, async () => {
          expect((await User.findById(uid))?.lastName).toBe(s.code);
        });
    }, 30000);
    it('isolates branding and keeps approval images private',async()=>{
      const token=(await login(second.code,'pw-ABC002').expect(200)).body.token;
      const auth='Bearer '+token;
      const img='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lH8AAAAASUVORK5CYII=';
      const settings={schoolName:'Second School',tagline:'Inspiring learners',primary:'#123456',accent:'#783215',themePreset:'sacred-ivory-emerald',brandLogo:img,reportSignature:img,reportStamp:img};
      const save=()=>request(app).put('/api/branding').set('Authorization',auth);
      await save().send({...settings,primary:'#eeeeee'}).expect(400);
      await save().send(settings).expect(200);
      const saved=(await request(app).get('/api/branding').set('Authorization',auth).expect(200)).body;
      expect(saved.reportStamp).toBe(img);
      expect(saved.reportSignature).toBe(img);
      const linked=(await request(app).get('/api/branding/login/ABC002').expect(200)).body;
      expect(linked).toMatchObject({schoolName:'Second School',logo:img,palette:{primary:'#123456'}});
      expect(linked).not.toHaveProperty('reportSignature');
      expect(linked).not.toHaveProperty('reportStamp');
      expect((await request(app).get('/api/branding/login/STP001').expect(200)).body.logo).toBe('');
      await request(app).get('/api/branding/login/UNKNOWN').expect(404);
      const media=await request(app).get('/api/content/media').set('Authorization',auth).expect(200);
      expect(media.body.media[0].url).toBe(img);
      await withSchool(second.id,async()=>{await Role.updateOne({name:'super_admin'},{name:'admin'})});
      await save().send(settings).expect(403);
      expect((await request(app).get('/api/branding').set('Authorization',auth).expect(200)).body.reportStamp).toBe('');
    });
  },
);
