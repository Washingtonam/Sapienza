import { describe, it, expect } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { app } from '../src/app.js';

describe.skipIf(!process.env.RECORD_TEST_PORT)('Platform identity', () => {
  it('allows only one owner, rotates recovery codes and revokes old sessions', async () => {
    const db = 'owner_' + new Types.ObjectId();
    const previous = process.env.SMS_OWNER_KEY;
    const proof = 'private-bootstrap-value';
    process.env.SMS_OWNER_KEY = proof;
    const info = { email: 'owner@example.org', password: 'long-test-password' };
    const access = (action: string, input: object) =>
      request(app)
        .post('/api/platform/access/' + action)
        .send(input);
    const call = (token: string, route = 'overview') =>
      request(app)
        .post('/api/platform/' + route)
        .set('Authorization', 'Bearer ' + token);
    try {
      await mongoose.connect(
        'mongodb://127.0.0.1:' +
          Number(process.env.RECORD_TEST_PORT) +
          '/' +
          db +
          '?directConnection=true',
      );
      await access('setup', info).expect(401);
      const first = await access('setup', { ...info, proof }).expect(200);
      await access('setup', {
        ...info,
        proof,
        email: 'second@example.org',
      }).expect(401);
      await call(proof).expect(401);
      await call(first.body.token, 'accounts')
        .send({ code: 'STP001', page: 0 })
        .expect(200);
      const login = await access('login', info).expect(200);
      await call(first.body.token).expect(401);
      const reset = {
        ...info,
        proof: first.body.recoveryCode,
        password: 'new-owner-password',
      };
      const recovered = await access('recover', reset).expect(200);
      await access('recover', reset).expect(401);
      await access('login', info).expect(401);
      await call(login.body.token).expect(401);
      await call(recovered.body.token, 'logout').expect(204);
      await call(recovered.body.token).expect(401);
      const last = await access('login', reset).expect(200);
      await mongoose.connection
        .db!.collection('smsPlatformOwner')
        .updateOne({}, { $set: { expiresAt: new Date(0) } });
      await call(last.body.token).expect(401);
    } finally {
      if (mongoose.connection.name === db)
        await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
      if (previous === undefined) delete process.env.SMS_OWNER_KEY;
      else process.env.SMS_OWNER_KEY = previous;
    }
  }, 60000);
});
