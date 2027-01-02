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
  it('recognizes individual student enrollment without AI, including aliases and a common typo', async () => {
    const articles = availableHelpArticles(['secretary'], ['academics:enroll']);
    for (const question of [
      'add student',
      'register a student',
      'enrol a student',
      'add studnet',
      'adding a new learner',
      'registered student'
    ]) {
      expect(bestHelpArticle(question, articles)?.id).toBe('enroll-individual-student');
      const answer = await answerHelpQuestion({
        question,
        currentPath: '/staff/students',
        roleNames: ['secretary'],
        permissions: ['academics:enroll'],
        userId: 'secretary-test-id'
      });
      expect(answer.kind).toBe('verified');
      expect(answer.answer).toContain('Select Register new student.');
      expect(answer.sources).toEqual([{ title: 'Registering a new student', href: '/staff/students' }]);
    }
  });

  it('provides role-specific enrollment destinations and validates current-page context', async () => {
    const rolePaths = [
      { role: 'teacher', path: '/staff/students' },
      { role: 'secretary', path: '/staff/students' },
      { role: 'registrar', path: '/registrar/students' },
      { role: 'admin', path: '/admin/students' },
      { role: 'super_admin', path: '/admin/students' }
    ];

    for (const { role, path } of rolePaths) {
      const answer = await answerHelpQuestion({
        question: 'add a student',
        currentPath: path,
        roleNames: [role],
        permissions: ['academics:enroll'],
        userId: `${role}-test-id`
      });
      expect(answer.sources).toEqual([{ title: 'Registering a new student', href: path }]);
      expect(answer.answer).toContain('You are already on Registering a new student.');
      expect(accessibleHelpPage('/admin/students', ['secretary'], ['academics:enroll'])).toBeUndefined();
    }

    expect(availableHelpArticles(['teacher'], [])).toEqual([]);
  });

  it('keeps individual enrollment distinct from spreadsheet imports', () => {
    const articles = availableHelpArticles(['secretary'], ['academics:enroll']);
    expect(bestHelpArticle('add a student', articles)?.id).toBe('enroll-individual-student');
    expect(bestHelpArticle('upload students from a spreadsheet', articles)?.id).toBe('import-student-roster');
    expect(bestHelpArticle('register students from CSV', articles)?.id).toBe('import-student-roster');
  });

  it('answers teacher attendance questions from verified steps', async () => {
    const answer = await answerHelpQuestion({
      question: 'How do I take attendance?',
      currentPath: '/staff/attendance',
      roleNames: ['teacher'],
      permissions: ['records:read', 'records:manage'],
      userId: 'teacher-test-id'
    });

    expect(answer.answer).toContain('Choose your class and the date.');
    expect(answer.answer).toContain('Save class roll call');
    expect(answer.answer).toContain('You are already on Taking attendance in the staff portal.');
    expect(answer.sources).toEqual([{
      title: 'Taking attendance in the staff portal',
      href: '/staff/attendance'
    }]);
  });

  it('answers secretary student-roster import questions without broadening access', async () => {
    const articles = availableHelpArticles(['secretary'], ['academics:enroll']);
    const answer = await answerHelpQuestion({
      question: 'How do I upload a student roster?',
      currentPath: '/staff/students',
      roleNames: ['secretary'],
      permissions: ['academics:enroll'],
      userId: 'secretary-test-id'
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

  it('does not guess at transcript uploads or ambiguous and unmatched questions', async () => {
    const secretaryArticles = availableHelpArticles(['secretary'], ['academics:enroll', 'guardians:manage']);
    for (const question of ['How do I upload a transcript file?', 'How do I upload a student transcript?']) {
      const answer = await answerHelpQuestion({
        question,
        currentPath: '/staff/students',
        roleNames: ['secretary'],
        permissions: ['academics:enroll', 'guardians:manage'],
        userId: 'secretary-test-id'
      });
      expect(answer.answer).toBe(unsupportedHelpAnswer);
      expect(answer.sources).toEqual([{ title: 'Support desk', href: '/support' }]);
    }
    expect(bestHelpArticle('How do I do something not documented?', secretaryArticles)).toBeUndefined();
  });

  it('keeps the answer source and content limited to static guidance, not user records or actions', async () => {
    const answer = await answerHelpQuestion({
      question: 'How do I publish an assignment?',
      currentPath: '/staff/assignments',
      roleNames: ['teacher'],
      permissions: ['records:read', 'records:manage'],
      userId: 'teacher-test-id'
    });

    expect(answer.answer).toContain('Publish assignment');
    expect(answer.answer).not.toContain('studentName');
    expect(answer.sources.every((source) => source.href.startsWith('/'))).toBe(true);
    expect(helpArticles.every((article) => article.steps.length > 0)).toBe(true);
  });
});

it('explains the new dashboard to administrators only', async () => {
  const reply = await answerHelpQuestion({
    question: 'How do I use the dashboard?', currentPath: '/admin',
    roleNames: ['admin'], permissions: ['reports:read'], userId: 'admin'
  });
  expect(reply.kind).toBe('verified');
  expect(reply.answer).toContain('Needs attention');
  expect(reply.sources[0].href).toBe('/admin');
  expect(availableHelpArticles(['student'], ['reports:read']).some(a => a.id === 'admin-home')).toBe(false);
});
