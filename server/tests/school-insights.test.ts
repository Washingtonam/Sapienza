import { describe, expect, it, vi, afterEach } from 'vitest';
import { Role } from '../src/models/Role.js';
import { SchoolYear } from '../src/models/SchoolYear.js';
import { Invoice } from '../src/models/Invoice.js';
import { Payment } from '../src/models/Payment.js';
import { schoolInsights } from '../src/services/school-insights.js';
import type { AuthenticatedUser } from '../src/types/auth.js';

const user: AuthenticatedUser = {
  id: 'test',
  email: 'test@example.org',
  roleIds: [],
};
function setup() {
  vi.spyOn(Role, 'find').mockReturnValue({
    select: () => ({
      lean: async () => [
        {
          permissions: [
            'reports:read',
            'finance:read',
            'finance:payment:approve',
            'records:read',
          ],
        },
      ],
    }),
  } as never);
  vi.spyOn(SchoolYear, 'findOne').mockReturnValue({
    sort: () => ({ select: () => ({ lean: async () => null }) }),
  } as never);
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});
describe('school insights', () => {
  it('respects office permission ceilings and schoolwide scope', async () => {
    setup();
    const r = await schoolInsights({
      ...user,
      permissionCeiling: ['reports:read', 'records:read'],
    });
    expect(JSON.parse(JSON.stringify(r))).toEqual({
      day: expect.any(String),
      code: 'STP001',
      terms: [],
    });
  });
  it('uses Lagos midnight, approved balances and separate payment approvals', async () => {
    setup();
    vi.useFakeTimers().setSystemTime(new Date('2026-02-10T23:30:00Z'));
    const bills = vi.spyOn(Invoice, 'aggregate').mockResolvedValue([]);
    vi.spyOn(Payment, 'aggregate').mockResolvedValue([]);
    vi.spyOn(Payment, 'countDocuments').mockResolvedValue(2);
    const r = await schoolInsights(user);
    expect(r.day).toBe('2026-02-11');
    expect(r.payments).toBe(2);
    expect(r.invoices).toBeUndefined();
    expect(bills.mock.calls[0][0]?.[0]).toMatchObject({
      $match: {
        balance: { $gt: 0 },
        dueDate: { $lt: new Date('2026-02-10T23:00:00Z') },
        $or: [
          { approvalStatus: 'approved' },
          { approvalStatus: { $exists: false } },
        ],
      },
    });
  });
});
