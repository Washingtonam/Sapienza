import express from 'express';
import { Types } from 'mongoose';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/models/User.js', () => ({ User: { findById: vi.fn() } }));
vi.mock('../src/models/Role.js', () => ({ Role: { find: vi.fn(), exists: vi.fn() } }));
vi.mock('../src/models/SchoolSettings.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/models/SchoolSettings.js')>();
  return { ...actual, SchoolSettings: { findOne: vi.fn(), findOneAndUpdate: vi.fn() } };
});
vi.mock('../src/services/audit.js', () => ({ writeAuditLog: vi.fn() }));

import contentRoutes from '../src/routes/content.js';
import { Role } from '../src/models/Role.js';
import { SchoolSettings, defaultSchoolSettings } from '../src/models/SchoolSettings.js';
import { User } from '../src/models/User.js';
import { createAccessToken } from '../src/services/tokens.js';

const userId = new Types.ObjectId();
const roleId = new Types.ObjectId();
let savedSettings: Record<string, unknown>;

const app = express();
app.use(express.json());
app.use('/api/content', contentRoutes);
app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  response.status(500).json({ error: error instanceof Error ? error.message : 'Internal server error' });
});

function configureUser(permissions: string[]) {
  vi.mocked(User.findById).mockReturnValue({
    select: () => ({
      lean: async () => ({
        _id: userId,
        email: 'admin@sapienza.test',
        roleIds: [roleId],
        status: 'active',
        mustChangePassword: false,
        authVersion: 0
      })
    })
  } as never);
  vi.mocked(Role.find).mockReturnValue({
    select: () => ({
      lean: async () => [{ _id: roleId, name: 'admin', permissions }]
    })
  } as never);
}

function authHeader() {
  return `Bearer ${createAccessToken({ id: String(userId), email: 'admin@sapienza.test', roleIds: [roleId] })}`;
}

describe('school settings routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    savedSettings = { ...defaultSchoolSettings };
    vi.mocked(SchoolSettings.findOne).mockImplementation(((() => ({
      lean: async () => savedSettings
    })) as never));
    vi.mocked(SchoolSettings.findOneAndUpdate).mockImplementation(((() => {
      const settings = { ...savedSettings, _id: new Types.ObjectId(), id: String(new Types.ObjectId()) };
      return {
        id: settings.id,
        toObject: () => settings
      };
    }) as never));
  });

  it('saves and returns the explicit Catholic School tagline', async () => {
    configureUser(['content:manage']);
    vi.mocked(SchoolSettings.findOneAndUpdate).mockImplementation(((filter, update) => {
      savedSettings = { ...defaultSchoolSettings, ...update as object };
      const id = new Types.ObjectId();
      return {
        id: String(id),
        toObject: () => ({ ...savedSettings, _id: id })
      };
    }) as never);

    const saved = await request(app)
      .put('/api/content/settings')
      .set('Authorization', authHeader())
      .send({ schoolName: 'Saint Peter Catholic School', tagline: 'Catholic School' });

    expect(saved.status).toBe(200);
    expect(saved.body.settings.tagline).toBe('Catholic School');

    const read = await request(app).get('/api/content/settings');
    expect(read.status).toBe(200);
    expect(read.body.settings.tagline).toBe('Catholic School');
  });

  it('preserves a regular custom tagline', async () => {
    configureUser(['content:manage']);
    vi.mocked(SchoolSettings.findOneAndUpdate).mockImplementation(((filter, update) => {
      savedSettings = { ...defaultSchoolSettings, ...update as object };
      const id = new Types.ObjectId();
      return {
        id: String(id),
        toObject: () => ({ ...savedSettings, _id: id })
      };
    }) as never);

    const response = await request(app)
      .put('/api/content/settings')
      .set('Authorization', authHeader())
      .send({ schoolName: 'Saint Peter Catholic School', tagline: 'Learning with faith and purpose' });

    expect(response.status).toBe(200);
    expect(response.body.settings.tagline).toBe('Learning with faith and purpose');
  });

  it('requires content management permission to save branding', async () => {
    configureUser(['media:manage']);

    const response = await request(app)
      .put('/api/content/settings')
      .set('Authorization', authHeader())
      .send({ schoolName: 'Saint Peter Catholic School', tagline: 'A new tagline' });

    expect(response.status).toBe(403);
    expect(SchoolSettings.findOneAndUpdate).not.toHaveBeenCalled();
  });
});
