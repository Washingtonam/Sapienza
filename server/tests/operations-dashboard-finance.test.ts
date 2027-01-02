import express from 'express';
import { Types } from 'mongoose';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/models/User.js', () => ({ User: { findById: vi.fn() } }));
vi.mock('../src/models/Role.js', () => ({ Role: { find: vi.fn() } }));
vi.mock('../src/models/Student.js', () => ({ Student: { countDocuments: vi.fn() } }));
vi.mock('../src/models/AttendanceRecord.js', () => ({ AttendanceRecord: { aggregate: vi.fn() } }));
vi.mock('../src/models/Invoice.js', () => ({ Invoice: { aggregate: vi.fn() } }));
vi.mock('../src/models/CbtAttempt.js', () => ({ CbtAttempt: { aggregate: vi.fn(), updateMany: vi.fn().mockResolvedValue({ modifiedCount: 0 }) } }));
vi.mock('../src/models/SupportTicket.js', () => ({ SupportTicket: { countDocuments: vi.fn() } }));
vi.mock('../src/models/MaintenanceRequest.js', () => ({ MaintenanceRequest: { countDocuments: vi.fn() } }));
vi.mock('../src/models/StaffClockRecord.js', () => ({ StaffClockRecord: { countDocuments: vi.fn() } }));
vi.mock('../src/models/AdmissionsInquiry.js', () => ({ AdmissionsInquiry: { countDocuments: vi.fn() } }));

import operationsRoutes from '../src/routes/operations.js';
import { AdmissionsInquiry } from '../src/models/AdmissionsInquiry.js';
import { AttendanceRecord } from '../src/models/AttendanceRecord.js';
import { CbtAttempt } from '../src/models/CbtAttempt.js';
import { Invoice } from '../src/models/Invoice.js';
import { MaintenanceRequest } from '../src/models/MaintenanceRequest.js';
import { Role } from '../src/models/Role.js';
import { StaffClockRecord } from '../src/models/StaffClockRecord.js';
import { Student } from '../src/models/Student.js';
import { SupportTicket } from '../src/models/SupportTicket.js';
import { User } from '../src/models/User.js';
import { createAccessToken } from '../src/services/tokens.js';

const app = express();
app.use('/api/operations', operationsRoutes);
app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  response.status(500).json({ error: error instanceof Error ? error.message : 'Internal server error' });
});

const userId = new Types.ObjectId();
const roleId = new Types.ObjectId();

describe('GET /api/operations/dashboard finance totals', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
        lean: async () => [{ permissions: ['reports:read'] }]
      })
    } as never);
    vi.mocked(Student.countDocuments).mockResolvedValue(0 as never);
    vi.mocked(AttendanceRecord.aggregate).mockResolvedValue([] as never);
    vi.mocked(Invoice.aggregate).mockResolvedValue([] as never);
    vi.mocked(CbtAttempt.aggregate).mockResolvedValue([] as never);
    vi.mocked(SupportTicket.countDocuments).mockResolvedValue(0 as never);
    vi.mocked(MaintenanceRequest.countDocuments).mockResolvedValue(0 as never);
    vi.mocked(StaffClockRecord.countDocuments).mockResolvedValue(0 as never);
    vi.mocked(AdmissionsInquiry.countDocuments).mockResolvedValue(0 as never);
  });

  it('excludes pending and rejected invoices from billed and outstanding dashboard totals', async () => {
    const token = createAccessToken({
      id: String(userId),
      email: 'admin@sapienza.test',
      roleIds: [roleId]
    });

    const response = await request(app)
      .get('/api/operations/dashboard')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status, JSON.stringify(response.body)).toBe(200);
    const approvedInvoiceFilter = {
      $or: [{ approvalStatus: 'approved' }, { approvalStatus: { $exists: false } }]
    };
    expect(Invoice.aggregate).toHaveBeenCalledTimes(2);
    for (const [pipeline] of vi.mocked(Invoice.aggregate).mock.calls) {
      expect(pipeline[0]).toEqual({ $match: approvedInvoiceFilter });
    }
  });
});
