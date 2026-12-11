import { describe, expect, it, vi } from 'vitest';
import { sendAbsenceWebhook } from '../src/services/absence-notifications.js';

describe('absence notification provider outcomes', () => {
  it('skips delivery when a provider endpoint or credential is unavailable', async () => {
    const fetcher = vi.fn();
    const result = await sendAbsenceWebhook({
      channel: 'email',
      to: 'guardian@example.test',
      consecutiveAbsences: 2,
      audience: 'guardian',
      provider: { url: 'https://mail.example.test/send' },
      fetcher
    });
    expect(result).toEqual({ status: 'skipped', outcome: 'provider_not_configured' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('records provider acceptance without claiming the message was delivered', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    const result = await sendAbsenceWebhook({
      channel: 'sms',
      to: '+10000000000',
      consecutiveAbsences: 3,
      audience: 'guardian',
      provider: { url: 'https://sms.example.test/send', token: 'test-token' },
      fetcher
    });
    expect(result).toEqual({ status: 'accepted', outcome: 'provider_accepted' });
    const payload = JSON.parse(fetcher.mock.calls[0][1].body as string) as { text: string };
    expect(payload.text).toContain('child linked to your account');
    expect(payload.text).not.toContain('student-');
  });

  it('records HTTP and transport failures without reporting success', async () => {
    const httpFailure = await sendAbsenceWebhook({
      channel: 'email',
      to: 'guardian@example.test',
      consecutiveAbsences: 2,
      audience: 'guardian',
      provider: { url: 'https://mail.example.test/send', token: 'test-token' },
      fetcher: vi.fn().mockResolvedValue(new Response(null, { status: 503 }))
    });
    const networkFailure = await sendAbsenceWebhook({
      channel: 'email',
      to: 'guardian@example.test',
      consecutiveAbsences: 2,
      audience: 'guardian',
      provider: { url: 'https://mail.example.test/send', token: 'test-token' },
      fetcher: vi.fn().mockRejectedValue(new Error('offline'))
    });
    expect(httpFailure.status).toBe('failed');
    expect(networkFailure).toEqual({ status: 'failed', outcome: 'provider_request_failed' });
  });

  it('uses staff-scoped copy without including student identity', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    await sendAbsenceWebhook({
      channel: 'email',
      to: 'staff@example.test',
      consecutiveAbsences: 2,
      audience: 'staff',
      provider: { url: 'https://mail.example.test/send', token: 'test-token' },
      fetcher
    });
    const payload = JSON.parse(fetcher.mock.calls[0][1].body as string) as { text: string };
    expect(payload.text).toContain('authorized school scope');
    expect(payload.text).not.toContain('student-');
  });
});
