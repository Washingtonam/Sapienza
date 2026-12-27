import {
  currentSchool,
  schoolEpoch,
  multipleSchools,
  originalSchool,
  schools,
} from '../config/school.js';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import type { AuthenticatedUser } from '../types/auth.js';

type TokenPayload = Pick<AuthenticatedUser, 'id' | 'email'> & {
  schoolId: string;
  epoch?: number;
  roleIds: string[];
  authVersion: number;
};

export function createAccessToken(user: AuthenticatedUser) {
  return jwt.sign(
    {
      schoolId: currentSchool().id,
      epoch: schoolEpoch(currentSchool()),
      id: user.id,
      email: user.email,
      roleIds: user.roleIds.map(String),
      authVersion: user.authVersion ?? 0,
    } satisfies TokenPayload,
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'] },
  );
}

export function verifySession(token: string): TokenPayload {
  const payload = jwt.verify(token, env.JWT_SECRET);
  if (
    typeof payload === 'string' ||
    !payload.id ||
    !payload.email ||
    !Array.isArray(payload.roleIds)
  ) {
    throw new Error('Invalid access token');
  }
  // Only the first school ever issued unscoped sessions.
  const schoolId =
    payload.schoolId === undefined && !multipleSchools()
      ? originalSchool.id
      : payload.schoolId;
  if (
    !schools().some(
      (s) => s.id === schoolId && schoolEpoch(s) === (payload.epoch ?? 0),
    )
  )
    throw new Error('Invalid school');
  return {
    schoolId,
    id: String(payload.id),
    email: String(payload.email),
    roleIds: payload.roleIds.map(String),
    authVersion:
      typeof payload.authVersion === 'number' ? payload.authVersion : 0,
  };
}

export function readAccessToken(token: string) {
  const session = verifySession(token);
  if (session.schoolId !== currentSchool().id)
    throw new Error('Invalid school');
  return session;
}
