import { expect, it } from 'vitest';
import request from 'supertest';
import { clientOrigins, env } from '../src/config/env.js';
import { app } from '../src/app.js';

const custom = 'https://sms.marthington.com.ng';
const legacy = 'https://sapienza-xi.vercel.app';

it('normalizes frontend origins and rejects invalid entries', () => {
  expect(clientOrigins.parse(custom)).toEqual([custom]);
  expect(clientOrigins.parse(legacy + ', ' + custom + '/')).toEqual([legacy, custom]);
  for (const invalid of ['*', 'null', custom + '/login', custom + ',bad', 'file:///']) {
    expect(clientOrigins.safeParse(invalid).success).toBe(false);
  }
});

it('returns only the requesting allowed origin on login preflight and actual responses', async () => {
  const origins = env.CLIENT_ORIGIN;
  const previous = [...origins];
  try {
    origins.splice(0, origins.length, legacy, custom);
    for (const origin of origins) {
      const result = await request(app).options('/api/auth/login')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'content-type,authorization')
        .expect(204).expect('Access-Control-Allow-Origin', origin).expect('Vary', /Origin/);
      expect(result.headers['access-control-allow-methods']).toContain('POST');
      expect(result.headers['access-control-allow-headers']).toContain('content-type');
      await request(app).get('/health').set('Origin', origin).expect('Access-Control-Allow-Origin', origin);
    }
    const denied = await request(app).options('/api/auth/login').set('Origin', custom + '.example.org');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
    await request(app).get('/health').expect(200);
  } finally {
    origins.splice(0, origins.length, ...previous);
  }
});
