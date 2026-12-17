import { describe, expect, it } from 'vitest';
import {
  accessibleHelpPage,
  answerHelpQuestion,
  availableHelpArticles,
  bestHelpArticle,
  helpArticles,
  unsupportedHelpAnswer
} from '../src/services/help-assistant.js';

describe('role-aware help content', () => {
  it('answers teacher attendance questions from verified steps', () => {
    const answer = answerHelpQuestion({
      question: 'How do I take attendance?',
      currentPath: '/staff/attendance',
      roleNames: ['teacher'],
      permissions: ['records:read', 'records:manage']
    });

    expect(answer.answer).toContain('Choose your class and the date.');
    expect(answer.answer).toContain('Save class roll call');
    expect(answer.answer).toContain('You are already on Taking attendance in the staff portal.');
    expect(answer.sources).toEqual([{
      title: 'Taking attendance in the staff portal',
      href: '/staff/attendance'
    }]);
  });

  it('answers secretary student-roster import questions without broadening access', () => {
    const articles = availableHelpArticles(['secretary'], ['academics:enroll']);
    const answer = answerHelpQuestion({
      question: 'How do I upload a student roster?',
      currentPath: '/staff/students',
      roleNames: ['secretary'],
      permissions: ['academics:enroll']
    });

    expect(bestHelpArticle('How do I upload a student roster?', articles)?.id).toBe('import-student-roster');
    expect(answer.answer).toContain('Download the formatted Excel template');
    expect(answer.answer).toContain('Review the import preview');
    expect(answer.sources).toEqual([{
      title: 'Importing a student roster',
      href: '/staff/students?action=spreadsheet'
    }]);
    expect(bestHelpArticle('How do I publish an assignment?', articles)).toBeUndefined();
  });

  it('filters articles by both role and the server-granted permissions', () => {
    expect(availableHelpArticles(['admin'], []).map((article) => article.id)).toEqual([]);
    expect(availableHelpArticles(['secretary'], ['academics:enroll']).map((article) => article.id))
      .not.toContain('import-staff-roster');
  });

  it('uses only an authorized current page to add context or disambiguate', () => {
    expect(accessibleHelpPage('/admin/guardians', ['secretary'], ['guardians:manage'])).toBeUndefined();
    expect(accessibleHelpPage('/staff/guardians', ['secretary'], ['guardians:manage']))
      .toBe('Linking a parent account to a student');
    expect(bestHelpArticle(
      'What should I do?',
      availableHelpArticles(['teacher'], ['records:read', 'records:manage']),
      'Taking attendance in the staff portal'
    )).toBeUndefined();
  });

  it('does not guess at transcript uploads or ambiguous and unmatched questions', () => {
    const secretaryArticles = availableHelpArticles(['secretary'], ['academics:enroll', 'guardians:manage']);
    for (const question of ['How do I upload a transcript file?', 'How do I upload a student transcript?']) {
      const answer = answerHelpQuestion({
        question,
        currentPath: '/staff/students',
        roleNames: ['secretary'],
        permissions: ['academics:enroll', 'guardians:manage']
      });
      expect(answer.answer).toBe(unsupportedHelpAnswer);
      expect(answer.sources).toEqual([{ title: 'Support desk', href: '/support' }]);
    }
    expect(bestHelpArticle('How do I do something not documented?', secretaryArticles)).toBeUndefined();
  });

  it('keeps the answer source and content limited to static guidance, not user records or actions', () => {
    const answer = answerHelpQuestion({
      question: 'How do I publish an assignment?',
      currentPath: '/staff/assignments',
      roleNames: ['teacher'],
      permissions: ['records:read', 'records:manage']
    });

    expect(answer.answer).toContain('Publish assignment');
    expect(answer.answer).not.toContain('studentName');
    expect(answer.sources.every((source) => source.href.startsWith('/'))).toBe(true);
    expect(helpArticles.every((article) => article.steps.length > 0)).toBe(true);
  });
});
