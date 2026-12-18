import { describe, expect, it } from 'vitest';
import { buildSupportWhatsAppUrl } from '../../client/src/contact-links';

describe('Support WhatsApp draft', () => {
  it('creates an editable draft for the configured support number using only the latest question', () => {
    const url = buildSupportWhatsAppUrl('How do I add a student?');
    expect(url).toBeTruthy();

    const parsedUrl = new URL(url!);
    expect(parsedUrl.origin).toBe('https://wa.me');
    expect(parsedUrl.pathname).toBe('/2348129097599');
    expect(parsedUrl.searchParams.get('text')).toBe(
      'Hello, I need help using the Sapienza school platform.\n\nMy question: How do I add a student?'
    );
    expect(url).not.toContain('chatHistory');
    expect(url).not.toContain('studentId');
  });

  it('does not create a WhatsApp draft for an empty question', () => {
    expect(buildSupportWhatsAppUrl(' \n ')).toBeNull();
  });
});
