import { describe, expect, it } from 'vitest';
import { AIUsage } from '../src/models/AIUsage.js';

describe('help assistant privacy', () => {
  it('keeps prompts and conversation text out of the usage ledger schema', () => {
    const storedFields = Object.keys(AIUsage.schema.paths);
    expect(storedFields).toContain('requestId');
    expect(storedFields).toContain('inputTokens');
    expect(storedFields).not.toContain('question');
    expect(storedFields).not.toContain('prompt');
    expect(storedFields).not.toContain('answer');
    expect(storedFields).not.toContain('messages');
    expect(storedFields).not.toContain('transcript');
  });
});
