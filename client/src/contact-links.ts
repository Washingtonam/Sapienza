export const platformWhatsApp = '+2348129097599';

export function normalizeInternationalPhone(phoneNumber: string | undefined) {
  const value = phoneNumber?.trim();
  if (!value || !/^\+[0-9\s().-]+$/.test(value)) return null;
  const digits = value.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15 || digits.startsWith('0')) return null;
  return digits;
}

export function buildWhatsAppUrl(phoneNumber: string | undefined, message: string) {
  const phone = normalizeInternationalPhone(phoneNumber);
  if (!phone) return null;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function buildSupportWhatsAppUrl(question: string) {
  const conciseQuestion = question.trim().replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').slice(0, 500);
  if (!conciseQuestion) return null;
  return buildWhatsAppUrl(
    platformWhatsApp,
    `Hello, I need help using the Sapienza school platform.\n\nMy question: ${conciseQuestion}`
  );
}

export function phoneCallUrl(phoneNumber: string | undefined) {
  const value = phoneNumber?.trim();
  if (!value) return null;
  return `tel:${encodeURIComponent(value)}`;
}

export function emailUrl(email: string | undefined) {
  const value = email?.trim();
  if (!value) return null;
  return `mailto:${encodeURIComponent(value)}`;
}
