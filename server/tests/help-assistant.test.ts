import { describe, expect, it } from 'vitest';
import {
  accessibleHelpPage,
  availableHelpArticles,
  bestHelpArticle,
  generateHelpAnswer,
  helpAssistantMessages,
  helpSourceFor,
  HelpAssistantUnavailableError,
  helpArticles,
  unsupportedHelpAnswer
} from '../src/services/help-assistant.js';

describe('role-aware help content', () => {
  it('offers attendance guidance to teachers and student roster import guidance to secretaries', () => {
    const teacherArticles = availableHelpArticles(['teacher'], ['records:read', 'records:manage', 'academics:enroll']);
    const secretaryArticles = availableHelpArticles(['secretary'], ['academics:enroll']);

    expect(bestHelpArticle('How do I take attendance?', teacherArticles)?.id).toBe('take-class-attendance');
    expect(helpSourceFor(helpArticles[0], ['teacher'])?.href).toBe('/staff/attendance');
    expect(bestHelpArticle('How do I upload a student roster?', secretaryArticles)?.id).toBe('import-student-roster');
    expect(helpSourceFor(helpArticles[1], ['secretary'])?.href).toBe('/staff/students?action=spreadsheet');
    expect(bestHelpArticle('How do I take attendance?', secretaryArticles)).toBeUndefined();
  });

  it('does not guess at transcript uploads or accept a client-claimed page as context', () => {
    const secretaryArticles = availableHelpArticles(['secretary'], ['academics:enroll']);
    expect(bestHelpArticle('How do I upload a transcript file?', secretaryArticles)).toBeUndefined();
    expect(bestHelpArticle('How do I upload a student transcript?', secretaryArticles)).toBeUndefined();
    expect(unsupportedHelpAnswer).toContain('Support desk');
    expect(accessibleHelpPage('/admin/welfare/health', ['secretary'], ['academics:enroll'])).toBeUndefined();
    expect(accessibleHelpPage('/staff/students', ['secretary'], ['academics:enroll'])).toBe('Staff student register');
  });
});

describe('self-hosted help model requests', () => {
  const article = helpArticles[0];

  it('sends only the question and verified help context to the configured endpoint', async () => {
    let requestBody = '';
    const fetcher: typeof fetch = async (_input, init) => {
      requestBody = String(init?.body);
      return new Response(JSON.stringify({ choices: [{ message: { content: '1. Open Attendance.' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    };

    const answer = await generateHelpAnswer({
      article,
      currentPage: 'Staff attendance register',
      endpoint: 'http://localhost:11434/v1/chat/completions',
      model: 'local-help-model',
      fetcher
    });

    const body = JSON.parse(requestBody) as { messages: Array<{ role: string; content: string }> };
    expect(answer).toBe('1. Open Attendance.');
    expect(body.messages[0].role).toBe('system');
    expect(body.messages[1].content).toContain('verifiedHelpArticle');
    expect(body.messages[1].content).not.toContain('How do I take attendance?');
    expect(body.messages[1].content).not.toContain('studentName');
  });

  it('reports an unavailable or malformed model rather than returning a fabricated answer', async () => {
    await expect(generateHelpAnswer({ article })).rejects.toBeInstanceOf(HelpAssistantUnavailableError);
    await expect(generateHelpAnswer({
      article,
      endpoint: 'http://localhost:11434/v1/chat/completions',
      model: 'local-help-model',
      fetcher: async () => new Response('not json', { status: 503 })
    })).rejects.toBeInstanceOf(HelpAssistantUnavailableError);
  });

  it('keeps verified instructions ahead of user-provided prompt injection', () => {
    const messages = helpAssistantMessages(article);
    expect(messages[0].content).toContain('using only the verified help article');
    expect(messages[1].content).toContain('Taking attendance in the staff portal');
    expect(messages[1].content).not.toContain('student records');
  });
});
