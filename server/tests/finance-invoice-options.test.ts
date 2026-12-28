vi.mock('../src/services/technology-fee.js', async (importOriginal) => ({ ...await importOriginal<typeof import('../src/services/technology-fee.js')>(), activeFee: async () => undefined }));
import express from 'express';
import { Types } from 'mongoose';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/models/User.js', () => ({ User: { findById: vi.fn() } }));
vi.mock('../src/models/Role.js', () => ({ Role: { find: vi.fn() } }));
vi.mock('../src/models/Class.js', () => ({ SchoolClass: { find: vi.fn() } }));
vi.mock('../src/models/FeeStructure.js', () => ({ FeeStructure: { find: vi.fn() } }));
vi.mock('../src/models/StudentEnrollment.js', () => ({ StudentEnrollment: { find: vi.fn() } }));
vi.mock('../src/models/Term.js', () => ({ Term: { find: vi.fn() } }));

import financeRoutes from '../src/routes/finance.js';
import { Role } from '../src/models/Role.js';
import { User } from '../src/models/User.js';
import { SchoolClass } from '../src/models/Class.js';
import { FeeStructure } from '../src/models/FeeStructure.js';
import { StudentEnrollment } from '../src/models/StudentEnrollment.js';
import { Term } from '../src/models/Term.js';
import { createAccessToken } from '../src/services/tokens.js';

const app = express();
app.use('/api/finance', financeRoutes);
app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  response.status(500).json({ error: error instanceof Error ? error.message : 'Internal server error' });
});

const userId = new Types.ObjectId();
const roleId = new Types.ObjectId();
const schoolYearId = new Types.ObjectId();
const classId = new Types.ObjectId();
const termId = new Types.ObjectId();

describe('GET /api/finance/invoice-options', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(User.findById).mockReturnValue({
      select: () => ({
        lean: async () => ({
          _id: userId,
          email: 'finance@sapienza.test',
          roleIds: [roleId],
          status: 'active',
          mustChangePassword: false,
          authVersion: 0
        })
      })
    } as never);
    vi.mocked(Role.find).mockReturnValue({
      select: () => ({
        lean: async () => [{ permissions: ['finance:read'] }]
      })
    } as never);

    const classQuery = {
      populate: vi.fn(),
      sort: vi.fn(),
      lean: vi.fn()
    };
    classQuery.populate.mockReturnValue(classQuery);
    classQuery.sort.mockReturnValue(classQuery);
    classQuery.lean.mockResolvedValue([{
      _id: classId,
      name: 'Grade 1',
      schoolYearId: { _id: schoolYearId, name: '2026/2027', status: 'active' }
    }]);
    vi.mocked(SchoolClass.find).mockReturnValue(classQuery as never);

    const feeQuery = { populate: vi.fn(), sort: vi.fn(), lean: vi.fn() };
    feeQuery.populate.mockReturnValue(feeQuery);
    feeQuery.sort.mockReturnValue(feeQuery);
    feeQuery.lean.mockResolvedValue([]);
    vi.mocked(FeeStructure.find).mockReturnValue(feeQuery as never);

    const enrollmentQuery = { populate: vi.fn(), sort: vi.fn(), lean: vi.fn() };
    enrollmentQuery.populate.mockReturnValue(enrollmentQuery);
    enrollmentQuery.sort.mockReturnValue(enrollmentQuery);
    enrollmentQuery.lean.mockResolvedValue([]);
    vi.mocked(StudentEnrollment.find).mockReturnValue(enrollmentQuery as never);

    vi.mocked(Term.find).mockImplementation(((filter: { schoolYearId: { $in: string[] } }) => {
      const ids = filter.schoolYearId.$in.map(String);
      if (ids.some((id) => !Types.ObjectId.isValid(id))) {
        throw new Error(`Invalid schoolYearId passed to Term query: ${ids.join(',')}`);
      }
      return {
        select: () => ({
          sort: () => ({
            lean: async () => [{ _id: termId, name: 'Term 1', schoolYearId, order: 1 }]
          })
        })
      };
    }) as never);
  });

  it('uses the populated school-year ObjectId for the terms query and returns invoice options', async () => {
    const token = createAccessToken({
      id: String(userId),
      email: 'finance@sapienza.test',
      roleIds: [roleId]
    });

    const response = await request(app)
      .get('/api/finance/invoice-options')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(Term.find).toHaveBeenCalledWith({
      schoolYearId: { $in: [String(schoolYearId)] }
    });
    expect(response.body).toMatchObject({
      classes: [{ name: 'Grade 1' }],
      terms: [{ name: 'Term 1' }],
      feeStructures: [],
      enrollments: []
    });
  });
});
