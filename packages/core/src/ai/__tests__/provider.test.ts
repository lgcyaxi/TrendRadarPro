import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AIConfig } from '../../config/types.js';
import { AIProvider } from '../provider.js';

function testConfig(overrides: Partial<AIConfig> = {}): AIConfig {
  return {
    model: 'test-model',
    apiKey: 'test-key',
    apiBase: 'https://ai.example/v1',
    timeoutMs: 1000,
    temperature: 0.2,
    maxTokens: 128,
    analysis: {
      enabled: true,
      language: 'zh-CN',
      promptFile: 'config/ai_analysis_prompt.txt',
      mode: 'full',
      maxNews: 10,
      includeRss: true,
      includeStandalone: false,
    },
    translation: {
      enabled: false,
      language: 'zh-CN',
      promptFile: 'config/ai_translation_prompt.txt',
    },
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AIProvider', () => {
  it('calls an OpenAI-compatible chat completions endpoint and parses the response', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            model: 'responding-model',
            choices: [{ message: { content: 'AI analysis result' } }],
            usage: { total_tokens: 42 },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await new AIProvider(testConfig()).analyze(
      [
        {
          title: 'Trending item',
          bodyText: 'The full article says the trend is accelerating.',
          sourceName: 'test-source',
          rank: 2,
        },
      ],
      { language: 'zh-CN', maxNews: 5 },
    );

    expect(result).toEqual({
      content: 'AI analysis result',
      model: 'responding-model',
      tokensUsed: 42,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://ai.example/v1/chat/completions');
    const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const requestBody = JSON.parse(String(request.body)) as {
      model: string;
      messages: Array<{ role: string; content: string }>;
      temperature: number;
      max_tokens: number;
    };

    expect(request).toMatchObject({
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-key',
      },
      signal: expect.any(AbortSignal),
    });
    expect(requestBody.model).toBe('test-model');
    expect(requestBody.messages[0]?.role).toBe('system');
    expect(requestBody.messages[0]?.content).toContain('专业的新闻分析师');
    expect(requestBody.messages[1]?.role).toBe('user');
    expect(requestBody.messages[1]?.content).toContain('[test-source] Trending item (rank: #2)');
    expect(requestBody.messages[1]?.content).toContain(
      'Body excerpt: The full article says the trend is accelerating.',
    );
    expect(requestBody.temperature).toBe(0.2);
    expect(requestBody.max_tokens).toBe(128);
  });

  it('surfaces non-2xx responses as AI API errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('invalid key', { status: 401 })),
    );

    await expect(new AIProvider(testConfig()).analyze([])).rejects.toThrow(
      'AI API error 401: invalid key',
    );
  });
});
