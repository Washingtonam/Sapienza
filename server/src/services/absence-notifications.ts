import { currentSchool, originalSchool } from '../config/school.js';
import { env } from '../config/env.js';

export type NotificationChannel = 'in_app' | 'email' | 'sms';
export type WebhookOutcome = { status: 'accepted' | 'failed' | 'skipped'; outcome: string };

export async function sendAbsenceWebhook(input: {
  channel: 'email' | 'sms';
  to: string;
  consecutiveAbsences: number;
  audience: 'guardian' | 'staff';
  fetcher?: typeof fetch;
  provider?: { url?: string; token?: string };
}): Promise<WebhookOutcome> {
  if (currentSchool() !== originalSchool) return { status:'skipped', outcome:'provider_not_configured' };
  const url = input.provider?.url ?? (input.channel === 'email' ? env.ABSENCE_EMAIL_WEBHOOK_URL : env.ABSENCE_SMS_WEBHOOK_URL);
  const token = input.provider?.token ?? (input.channel === 'email' ? env.ABSENCE_EMAIL_WEBHOOK_TOKEN : env.ABSENCE_SMS_WEBHOOK_TOKEN);
  if (!url || !token) return { status: 'skipped', outcome: 'provider_not_configured' };
  try {
    const response = await (input.fetcher ?? fetch)(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        to: input.to,
        subject: 'Attendance follow-up',
      text: `${input.audience === 'guardian' ? 'A child linked to your account' : 'A student in your authorized school scope'} has ${input.consecutiveAbsences} consecutive recorded absences. Please contact the school for follow-up.`
      })
    });
    return response.ok
      ? { status: 'accepted', outcome: 'provider_accepted' }
      : { status: 'failed', outcome: `provider_http_${response.status}` };
  } catch {
    return { status: 'failed', outcome: 'provider_request_failed' };
  }
}
