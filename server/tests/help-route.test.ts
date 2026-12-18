import { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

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
    ({ app } = await import('../src/app.js'));
    ({ Role } = await import('../src/models/Role.js'));
    ({ User } = await import('../src/models/User.js'));
    ({ createAccessToken } = await import('../src/services/tokens.js'));
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.restoreAllMocks();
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
        roles: ['teacher'],
        tenantId: 'client-controlled-school'
      });

    expect(response.status).toBe(400);
  });

  it('uses the authenticated teacher role and returns verified steps without a provider call', async () => {
    configureUser({ name: 'teacher', permissions: ['records:read', 'records:manage'] });
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const response = await request(app)
      .post('/api/help/chat')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'How do I take attendance?', currentPath: '/staff/attendance' });

    expect(response.status).toBe(200);
    expect(response.body.answer).toContain('Choose your class and the date.');
    expect(response.body.answer).toContain('Save class roll call');
    expect(response.body.kind).toBe('verified');
    expect(response.body.sources).toEqual([{
      title: 'Taking attendance in the staff portal',
      href: '/staff/attendance'
    }]);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('limits secretary answers and navigation to the secretary workflow', async () => {
    configureUser({ name: 'secretary', permissions: ['academics:enroll'] });
    const response = await request(app)
      .post('/api/help/chat')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'How do I upload a student roster?', currentPath: '/admin/welfare/health' });

    expect(response.status).toBe(200);
    expect(response.body.answer).toContain('Download the formatted Excel template');
    expect(response.body.sources).toEqual([{
      title: 'Importing a student roster',
      href: '/staff/students?action=spreadsheet'
    }]);
    expect(response.body.sources[0].href).not.toContain('/admin/welfare/health');
  });

  it('answers individual student enrollment locally and uses only the secretary destination', async () => {
    configureUser({ name: 'secretary', permissions: ['academics:enroll'] });
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);

    const response = await request(app)
      .post('/api/help/chat')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'add student', currentPath: '/admin/students' });

    expect(response.status).toBe(200);
    expect(response.body.kind).toBe('verified');
    expect(response.body.answer).toContain('Select Register new student.');
    expect(response.body.answer).not.toContain('You are already on');
    expect(response.body.sources).toEqual([{
      title: 'Registering a new student',
      href: '/staff/students'
    }]);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('returns a Support link for transcripts and other unmatched questions', async () => {
    configureUser({ name: 'secretary', permissions: ['academics:enroll'] });
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    for (const question of ['How do I upload a transcript file?', 'How do I update a transcript?']) {
      const response = await request(app)
        .post('/api/help/chat')
        .set('Authorization', `Bearer ${token()}`)
        .send({ question, currentPath: '/staff/students' });

      expect(response.status).toBe(200);
      expect(response.body.answer).toContain('can’t verify');
      expect(response.body.kind).toBe('support');
      expect(response.body.sources).toEqual([{ title: 'Support desk', href: '/support' }]);
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('rejects malformed or external current-page context', async () => {
    configureUser({ name: 'teacher', permissions: ['records:read', 'records:manage'] });
    const response = await request(app)
      .post('/api/help/chat')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'How do I take attendance?', currentPath: 'https://example.com' });
    expect(response.status).toBe(400);
  });

  it('rejects action payloads and does not log chat content', async () => {
    configureUser({ name: 'secretary', permissions: ['academics:enroll'] });
    const question = 'Create a student account for jane';
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const regularLog = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const response = await request(app)
      .post('/api/help/chat')
      .set('Authorization', `Bearer ${token()}`)
      .send({
        question,
        currentPath: '/staff/students',
        action: { type: 'create-student', name: 'Jane' }
      });

    expect(response.status).toBe(400);
    expect(errorLog.mock.calls.flat().join(' ')).not.toContain(question);
    expect(regularLog.mock.calls.flat().join(' ')).not.toContain(question);
    errorLog.mockRestore();
    regularLog.mockRestore();
  });

  it('surfaces role-service failures instead of returning a fabricated answer', async () => {
    configureUser({ name: 'teacher', permissions: ['records:read', 'records:manage'] });
    vi.mocked(Role.find)
      .mockImplementationOnce(() => ({
        select: () => ({ lean: async () => [{ _id: roleId, name: 'teacher', permissions: ['records:read', 'records:manage'] }] })
      } as never))
      .mockImplementationOnce(() => ({
        select: () => ({ lean: async () => { throw new Error('Role service unavailable'); } })
      } as never));
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await request(app)
      .post('/api/help/chat')
      .set('Authorization', `Bearer ${token()}`)
      .send({ question: 'How do I take attendance?', currentPath: '/staff/attendance' });

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: 'Internal server error' });
    expect(response.body.answer).toBeUndefined();
    errorLog.mockRestore();
  });
});
