import { expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';
import { originalSchool, resolveSchool } from '../src/config/school.js';
import { createAccessToken, readAccessToken } from '../src/services/tokens.js';

const user = { id: '1', email: 'a@example.org', roleIds: [] };
it('resolves the original code and legacy login', () => {
  expect(resolveSchool(' stp001 ')).toBe(originalSchool);
  expect(resolveSchool()).toBe(originalSchool);
  expect(resolveSchool('another')).toBeNull();
});
it('binds new sessions and accepts existing sessions for the first school', () => {
  expect(jwt.verify(createAccessToken(user), env.JWT_SECRET)).toMatchObject({ schoolId: originalSchool.id });
  expect(readAccessToken(jwt.sign(user, env.JWT_SECRET)).schoolId).toBe(originalSchool.id);
});
it('rejects even a correctly signed session from another school', () => {
  const token = jwt.sign({ ...user, schoolId: 'school-0002' }, env.JWT_SECRET);
  expect(() => readAccessToken(token)).toThrow('Invalid school');
});
