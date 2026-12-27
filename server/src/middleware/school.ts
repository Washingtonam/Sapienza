import type { RequestHandler } from 'express';
import { originalSchool, resolveSchool, withSchool } from '../config/school.js';
import { verifySession } from '../services/tokens.js';

export const schoolScope: RequestHandler = (req, res, next) => {
  const path = req.path.toLowerCase().replace(/\/+$/, '');
  const login = path === '/auth/login';
  const header = req.header('authorization');
  let id: string = originalSchool.id;
  if (login) {
    const code = req.body?.schoolCode;
    const school =
      typeof code === 'string' || code === undefined
        ? resolveSchool(code)
        : null;
    if (!school) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }
    id = school.id;
  } else if (header) {
    try {
      if (!header.startsWith('Bearer ')) throw new Error();
      id = verifySession(header.slice(7)).schoolId;
    } catch {
      res.status(401).json({ error: 'Invalid session' });
      return;
    }
  }
  if (
    req.header('x-school-code') !== undefined &&
    resolveSchool(req.header('x-school-code'))?.id !== id
  ) {
    res.status(403).json({ error: 'School mismatch' });
    return;
  }
  res.set('Cache-Control', 'private, no-store');
  withSchool(id, next);
};
