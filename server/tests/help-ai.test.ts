import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/models/AIUsage.js', () => ({
  AIMonthlyBudget: { updateOne: vi.fn(), findOneAndUpdate: vi.fn() },
  AIUserQuota: { updateOne: vi.fn(), findOneAndUpdate: vi.fn() },
  AIUsage: { create: vi.fn() }
}));

import {
  createHelpAIArticleResolver,
  createMongoHelpAIUsageMeter,
  HelpAIProviderError,
  isSafeGeneralHelpQuestion,
  OpenAIHelpArticleSelector,
  type HelpAIConfig
} from '../src/services/help-ai.js';
import { AIMonthlyBudget, AIUsage, AIUserQuota } from '../src/models/AIUsage.js';

const config: HelpAIConfig = {
  enabled: true,
  provider: 'openai',
  apiKey: 'test-key',
  model: 'test-model',
  deploymentId: 'school-deployment',
  monthlyBudgetMicros: 1_000_000,
  monthlyRequestLimit: 100,
  dailyUserRequestLimit: 10,
  maxConcurrentRequests: 2,
  inputRate: 1,
  outputRate: 1,
  pricingVersion: 'test-pricing',
  maxInputTokens: 1200,
  maxOutputTokens: 80,
  timeoutMs: 1000
};

describe('optional AI help article selection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reserves per-deployment budget atomically and reconciles provider-reported usage', async () => {
    vi.mocked(AIMonthlyBudget.updateOne).mockResolvedValue({} as never);
    vi.mocked(AIUserQuota.updateOne).mockResolvedValue({} as never);
    vi.mocked(AIMonthlyBudget.findOneAndUpdate).mockResolvedValue({ _id: 'school-deployment:2025-01' } as never);
    vi.mocked(AIUserQuota.findOneAndUpdate).mockResolvedValue({ _id: 'user-day' } as never);
    vi.mocked(AIUsage.create).mockResolvedValue({} as never);
    const meter = createMongoHelpAIUsageMeter(config, () => new Date('2025-01-02T12:00:00.000Z'));

    const reservation = await meter.reserve('authenticated-user-id');

    expect(reservation).toMatchObject({
      monthlyId: 'school-deployment:2025-01',
      reservedMicros: 1280
    });
    expect(AIMonthlyBudget.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: 'school-deployment:2025-01',
        $expr: expect.objectContaining({
          $and: expect.arrayContaining([{ $lt: ['$reservedRequests', 2] }])
        })
      }),
      { $inc: { reservedMicros: 1280, reservedRequests: 1 } },
      { new: true }
    );

    await meter.complete(reservation!, { articleId: 'article-id', inputTokens: 80, outputTokens: 20 }, 15);
    expect(AIUsage.create).toHaveBeenCalledWith(expect.objectContaining({
      requestId: reservation?.requestId,
      deploymentId: config.deploymentId,
      estimatedCostMicros: 100,
      inputTokens: 80,
      outputTokens: 20,
      status: 'completed'
    }));
    expect(AIMonthlyBudget.updateOne).toHaveBeenLastCalledWith(
      { _id: 'school-deployment:2025-01' },
      { $inc: { reservedMicros: -1280, reservedRequests: -1, spentMicros: 100, usedRequests: 1 } }
    );

    await meter.fail({ ...reservation!, requestId: 'failed-request-id' }, 20);
    expect(AIUsage.create).toHaveBeenLastCalledWith(expect.objectContaining({
      requestId: 'failed-request-id',
      status: 'failed',
      inputTokens: 0,
      outputTokens: 0
    }));
    expect(AIMonthlyBudget.updateOne).toHaveBeenLastCalledWith(
      { _id: 'school-deployment:2025-01' },
      { $inc: { reservedMicros: -1280, reservedRequests: -1, usedRequests: 1 } }
    );
  });

  it('does not reserve daily user quota when concurrent monthly reservation is denied', async () => {
    vi.mocked(AIMonthlyBudget.updateOne).mockResolvedValue({} as never);
    vi.mocked(AIMonthlyBudget.findOneAndUpdate)
      .mockResolvedValueOnce({ _id: 'school-deployment:2025-01' } as never)
      .mockResolvedValueOnce(null);
    vi.mocked(AIUserQuota.updateOne).mockResolvedValue({} as never);
    vi.mocked(AIUserQuota.findOneAndUpdate).mockResolvedValue({ _id: 'user-day' } as never);
    const meter = createMongoHelpAIUsageMeter(config, () => new Date('2025-01-02T12:00:00.000Z'));

    const reservations = await Promise.all([
      meter.reserve('first-user'),
      meter.reserve('second-user')
    ]);

    expect(reservations.filter(Boolean)).toHaveLength(1);
    expect(AIMonthlyBudget.findOneAndUpdate).toHaveBeenCalledTimes(2);
    expect(AIUserQuota.findOneAndUpdate).toHaveBeenCalledTimes(1);
  });

  it('sends only the question, validated page label, and eligible article summaries', async () => {
    let requestBody: Record<string, unknown> | undefined;
    const fetcher: typeof fetch = async (_url, init) => {
      requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({
        choices: [{ message: { content: '{"articleId":"attendance-help"}' } }],
        usage: { prompt_tokens: 90, completion_tokens: 8 }
      }), { status: 200 });
    };
    const selector = new OpenAIHelpArticleSelector(config, fetcher);

    await expect(selector.selectArticle({
      question: 'How do I print the class register?',
      currentPage: 'Attendance pulse',
      articles: [{ id: 'attendance-help', title: 'Attendance pulse', summary: 'Review attendance totals.' }]
    })).resolves.toEqual({ articleId: 'attendance-help', inputTokens: 90, outputTokens: 8 });

    const messages = requestBody?.messages as Array<{ content: string }>;
    expect(messages[1].content).toContain('"question":"How do I print the class register?"');
    expect(messages[1].content).toContain('"currentPage":"Attendance pulse"');
    expect(messages[1].content).toContain('"eligibleArticles"');
    expect(messages[1].content).not.toContain('actorId');
    expect(messages[1].content).not.toContain('studentId');
    expect(requestBody?.store).toBe(false);
  });

  it('keeps sensitive or data questions out of provider calls', async () => {
    expect(isSafeGeneralHelpQuestion('How do I upload a transcript file?')).toBe(false);
    expect(isSafeGeneralHelpQuestion('How many students were absent today?')).toBe(false);
    expect(isSafeGeneralHelpQuestion('How do I find John Smith?')).toBe(false);

    const selector = { selectArticle: vi.fn() };
    const meter = { reserve: vi.fn(), complete: vi.fn(), fail: vi.fn() };
    const resolve = createHelpAIArticleResolver(config, selector, meter);
    await expect(resolve({
      question: 'How many students were absent today?',
      actorId: 'server-user-id',
      articles: []
    })).resolves.toEqual({ status: 'disabled' });
    expect(selector.selectArticle).not.toHaveBeenCalled();
    expect(meter.reserve).not.toHaveBeenCalled();
  });

  it('strips unrecognized user-supplied terms before the provider call', async () => {
    const selector = {
      selectArticle: vi.fn().mockResolvedValue({ articleId: 'register-help', inputTokens: 50, outputTokens: 5 })
    };
    const reservation = {
      requestId: 'request-id',
      actorHash: 'actor-hash',
      monthlyId: 'school-deployment:2025-01',
      reservedMicros: 1,
      startedAt: Date.now()
    };
    const meter = {
      reserve: vi.fn().mockResolvedValue(reservation),
      complete: vi.fn().mockResolvedValue(undefined),
      fail: vi.fn()
    };
    const resolve = createHelpAIArticleResolver(config, selector, meter);

    await expect(resolve({
      question: 'How do I print the class register for jane?',
      actorId: 'server-user-id',
      articles: [{
        id: 'register-help',
        title: 'Class register',
        summary: 'View a class register.',
        keywords: ['print class register']
      }]
    })).resolves.toMatchObject({ status: 'selected', articleId: 'register-help' });

    expect(selector.selectArticle).toHaveBeenCalledWith({
      question: 'how do i print the class register for',
      currentPage: undefined,
      articles: [{ id: 'register-help', title: 'Class register', summary: 'View a class register.' }]
    });
  });

  it('uses local fallback when provider configuration or quota is unavailable', async () => {
    const selector = { selectArticle: vi.fn() };
    const unavailableMeter = { reserve: vi.fn().mockResolvedValue(undefined), complete: vi.fn(), fail: vi.fn() };
    const quotaLimitedResolver = createHelpAIArticleResolver(config, selector, unavailableMeter);
    await expect(quotaLimitedResolver({
      question: 'How do I print the class register?',
      actorId: 'server-user-id',
      articles: []
    })).resolves.toEqual({ status: 'limited' });
    expect(selector.selectArticle).not.toHaveBeenCalled();

    const disabledResolver = createHelpAIArticleResolver({ ...config, enabled: false }, selector, unavailableMeter);
    await expect(disabledResolver({
      question: 'How do I print the class register?',
      actorId: 'server-user-id',
      articles: []
    })).resolves.toEqual({ status: 'disabled' });
    expect(unavailableMeter.reserve).toHaveBeenCalledTimes(1);
  });

  it('accounts for provider failures without returning a generated or fabricated answer', async () => {
    const reservation = {
      requestId: 'request-id',
      actorHash: 'actor-hash',
      monthlyId: 'school-deployment:2025-01',
      reservedMicros: 1,
      startedAt: Date.now()
    };
    const selector = {
      selectArticle: vi.fn().mockRejectedValue(new HelpAIProviderError('provider unavailable'))
    };
    const meter = {
      reserve: vi.fn().mockResolvedValue(reservation),
      complete: vi.fn(),
      fail: vi.fn().mockResolvedValue(undefined)
    };
    const resolve = createHelpAIArticleResolver(config, selector, meter);

    await expect(resolve({
      question: 'How do I print the class register?',
      actorId: 'server-user-id',
      articles: [{ id: 'register-help', title: 'Class register', summary: 'View a class register.' }]
    })).resolves.toEqual({ status: 'unavailable' });
    expect(meter.fail).toHaveBeenCalledWith(reservation, expect.any(Number));
    expect(meter.complete).not.toHaveBeenCalled();
  });
});
