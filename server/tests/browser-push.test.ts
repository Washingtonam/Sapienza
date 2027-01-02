import { expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { endpoint, Device, credentials } from '../src/routes/push.js';
import { dispatchPush } from '../src/services/browser-push.js';
import { User } from '../src/models/User.js';
import { Notification } from '../src/models/Notification.js';
import { Role } from '../src/models/Role.js';
import { Notice } from '../src/models/Notice.js';
import { sendNotification } from 'web-push';
vi.mock('web-push', async (importOriginal) => ({
  ...(await importOriginal<typeof import('web-push')>()),
  sendNotification: vi.fn(),
}));

it('only sends to supported HTTPS push providers', () => {
  for (const url of [
    'http://fcm.googleapis.com/a',
    'https://localhost/test',
    'https://fcm.googleapis.com.invalid/test',
    'https://fcm.googleapis.com@invalid.com/test',
  ])
    expect(endpoint.safeParse(url).success).toBe(false);
  for (const host of [
    'web.push.apple.com',
    'fcm.googleapis.com',
    'updates.push.services.mozilla.com',
  ])
    expect(endpoint.safeParse('https://' + host + '/abc:xyz_12').success).toBe(
      true,
    );
});
it.runIf(process.env.PUSH_TEST_DB)(
  'delivers once per eligible device and retires expired subscriptions',
  async () => {
    await mongoose.connect(process.env.PUSH_TEST_DB!, {
      dbName: 'push_test_' + new mongoose.Types.ObjectId(),
    });
    try {
      const keys = await credentials();
      expect(keys.privateKey).toBeTruthy();
      expect(await credentials()).toEqual(keys);
      const student = await Role.create({ name: 'student' });
      const users = await User.create(
        ['a', 'b'].map((name, i) => ({
          email: name + '@example.test',
          firstName: name,
          lastName: name,
          passwordHash: 'test',
          roleIds: i ? [] : [student._id],
        })),
      );
      for (const u of users)
        await Device.create({
          recipientId: u.id,
          endpoint: 'https://fcm.googleapis.com/' + u.firstName,
          auth: 'demo',
          p256dh: 'demo',
          since: new Date(Date.now() - 5000),
          lastSent: new Date(Date.now() - 5000),
          expires: new Date(Date.now() + 360000),
        });
      await Notice.create({
        title: 'Hello',
        body: 'Private',
        category: 'update',
        status: 'published',
        createdBy: users[0]._id,
        audience: 'students',
        publishAt: new Date(),
      });
      await dispatchPush();
      await dispatchPush();
      expect(sendNotification).toHaveBeenCalledTimes(1);
      expect(vi.mocked(sendNotification).mock.calls[0][0].endpoint).toMatch(
        /\/a$/,
      );
      expect(vi.mocked(sendNotification).mock.calls[0][1]).toEqual(
        '{"test":false}',
      );
      vi.mocked(sendNotification).mockRejectedValueOnce({ statusCode: 410 });
      await Notification.create({
        recipientId: users[1].id,
        title: 'Payment',
        message: 'Private',
        type: 'payment.confirmed',
      });
      await dispatchPush();
      expect(await Device.countDocuments()).toBe(1);
    } finally {
      await mongoose.disconnect();
    }
  },
);
