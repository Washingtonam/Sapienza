import { describe, expect, it } from 'vitest';
import { canManageGuardianContacts, canReadStaffDirectory } from '../src/routes/contacts.js';
import { buildWhatsAppUrl, normalizeInternationalPhone } from '../../client/src/contact-links.ts';

describe('contact access policies', () => {
  it('limits staff directory access to administrators', () => {
    expect(canReadStaffDirectory(['admin'])).toBe(true);
    expect(canReadStaffDirectory(['super_admin'])).toBe(true);
    expect(canReadStaffDirectory(['teacher'])).toBe(false);
    expect(canReadStaffDirectory(['head_teacher'])).toBe(false);
  });

  it('limits guardian contact details to roles that already manage guardian links', () => {
    expect(canManageGuardianContacts(['secretary'])).toBe(true);
    expect(canManageGuardianContacts(['registrar'])).toBe(true);
    expect(canManageGuardianContacts(['admin'])).toBe(true);
    expect(canManageGuardianContacts(['teacher'])).toBe(false);
    expect(canManageGuardianContacts(['school_nurse'])).toBe(false);
  });
});

describe('WhatsApp contact links', () => {
  it('normalizes formatted international numbers and safely encodes draft text', () => {
    expect(normalizeInternationalPhone('+234 (800) 123-4567')).toBe('2348001234567');
    expect(buildWhatsAppUrl('+234 (800) 123-4567', 'Hello & welcome? #1'))
      .toBe('https://wa.me/2348001234567?text=Hello%20%26%20welcome%3F%20%231');
  });

  it('rejects missing, local-only, malformed, and out-of-range numbers', () => {
    expect(normalizeInternationalPhone(undefined)).toBeNull();
    expect(normalizeInternationalPhone('08001234567')).toBeNull();
    expect(normalizeInternationalPhone('+1234567')).toBeNull();
    expect(normalizeInternationalPhone('+1234567890123456')).toBeNull();
    expect(normalizeInternationalPhone('+12ab34567890')).toBeNull();
    expect(buildWhatsAppUrl('', 'draft')).toBeNull();
  });
});
