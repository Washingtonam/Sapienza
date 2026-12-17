import { Types } from 'mongoose';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/models/User.js', () => ({ User: { findById: vi.fn() } }));
vi.mock('../src/models/Role.js', () => ({ Role: { find: vi.fn() } }));

let app: (typeof import('../src/app.js'))['app'];
let Role: (typeof import('../src/models/Role.js'))['Role'];
let User: (typeof import('../src/models/User.js'))['User'];
let createAccessToken: (typeof import('../src/services/tokens.js'))['createAccessToken'];

const userId = new Types.ObjectId();
const roleId = new Types.ObjectId();

function configureUser(role: { name: string; permissions: string[] }) {
  const userQuery = {
    select: () => ({
      lean: async () => ({
        _id: userId,
        email: 'user@sapienza.test',
        roleIds: [roleId],
        status: 'active',
        mustChangePassword: false,
        authVersion: 0
      })
    })
  };
  const roleQuery = {
    select: () => ({
      lean: async () => [role]
    })
  };
  vi.mocked(User.findById).mockReturnValue(userQuery as never);
  vi.mocked(Role.find).mockReturnValue(roleQuery as never);
}

function token() {
  return createAccessToken({ id: String(userId), email: 'user@sapienza.test', roleIds: [roleId] });
}

describe('help chat route', () => {
  beforeAll(async () => {
    process.env.HELP_CHAT_API_URL = 'http://localhost:11434/v1/chat/completions';
    process.env.HELP_CHAT_MODEL = 'local-test-model';
    ({ app } = await import('../src/app.js'));
    ({ Role } = await import('../src/models/Role.js'));
    ({ User } = await import('../src/models/User.js'));
    ({ createAccessToken } = await import('../src/services/tokens.js'));
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('requires an authenticated account', async () => {
    const response = await request(app).post('/api/help/chat').send({
      question: 'How do I take attendance?',
      currentPath: '/staff/attendance'
    });
    expect(response.status).toBe(401);
  });

  it('rejects client-supplied role claims', async () => {
    configureUser({ name: 'secretary', permissions: ['academics:enroll'] });
    const response = await request(app)
      .post('/api/help/chat')
      .set('Authorization', `Bearer ${token()}`)
      .send({
        question: 'How do I take attendance?',
        currentPath: '/staff/attendance',
        roles: ['teacher']
      });

    expect(response.status).toBe(400);
  });

  it('uses server-loaded roles to keep attendance guidance out of a secretary account', async () => {
    configureUser({ name: 'secretary', permissions: ['academics:enroll'] });
    const response = await request(app)
      .post('/api/help/chat')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'How do I take attendance?', currentPath: '/staff/attendance' });

    expect(response.status).toBe(200);
    expect(response.body.answer).toContain('Support desk');
    expect(response.body.sources).toEqual([]);
  });

  it('returns a verified fallback for unsupported tasks without calling an AI service', async () => {
    configureUser({ name: 'secretary', permissions: ['academics:enroll'] });
    const response = await request(app)
      .post('/api/help/chat')
      .set('Authorization', `Bearer ${token()}`)
      .send({
        question: 'How do I upload a transcript file?',
        currentPath: '/staff/students'
      });

    expect(response.status).toBe(200);
    expect(response.body.answer).toContain('Support desk');
    expect(response.body.sources).toEqual([]);
  });

  it('rejects invalid client page context', async () => {
    configureUser({ name: 'teacher', permissions: ['records:read', 'records:manage'] });
    const response = await request(app)
      .post('/api/help/chat')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'How do I take attendance?', currentPath: 'https://example.com' });
    expect(response.status).toBe(400);
  });

  it('returns a sourced answer from the self-hosted model without sending the question', async () => {
    configureUser({ name: 'teacher', permissions: ['records:read', 'records:manage'] });
    let modelRequest = '';
    vi.stubGlobal('fetch', async (_input: RequestInfo | URL, init?: RequestInit) => {
      modelRequest = String(init?.body);
      return new Response(JSON.stringify({ choices: [{ message: { content: 'Choose a class, mark each status, and save the roll call.' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    });

    const response = await request(app)
      .post('/api/help/chat')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'How do I take attendance?', currentPath: '/staff/attendance' });

    expect(response.status).toBe(200);
    expect(response.body.answer).toContain('mark each status');
    expect(response.body.sources).toEqual([{ title: 'Taking attendance in the staff portal', href: '/staff/attendance' }]);
    expect(modelRequest).not.toContain('How do I take attendance?');
    expect(modelRequest).toContain('verifiedHelpArticle');
  });
});
