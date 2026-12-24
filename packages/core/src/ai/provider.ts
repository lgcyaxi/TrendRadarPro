import type { Logger } from 'pino';
import type { AIConfig } from '../config/types.js';
import type { NewsItem } from '../domain/entities.js';
import type { AnalysisOptions, AnalysisResult, IAIProvider } from '../domain/interfaces.js';

const DEFAULT_SYSTEM_PROMPT = `你是一位专业的新闻分析师。请分析热点新闻，并只输出 Markdown（不要 HTML，不要表格）。

必须使用以下结构：

## Summary
用 2-3 句概括当天整体态势。

## Key Trends
- 3-5 条趋势；每条以一个短粗体标题开头，随后说明证据和影响。

## Important Stories
- 2-4 条最重要的具体新闻；说明它为什么重要。

## Risks & Uncertainties
- 如有，列出解释不确定性、冲突信息或潜在风险的 1-3 点。

## Bottom Line
一段可执行的判断或建议。

要求：使用与新闻语言一致的输出语言；事实必须来自输入；不要编造数据；保留必要的平台上下文；每条不超过 3 行。`;

/**
 * The Kimi and MiniMax models always think, at full effort unless asked for less,
 * and have a fixed temperature: Kimi answers any other value with an error.
 */
function generationFields({ provider, temperature, maxTokens }: AIConfig) {
  if (provider === 'kimi' || provider === 'minimax') {
    return { max_completion_tokens: maxTokens, reasoning_effort: 'low' };
  }
  return { temperature, max_tokens: maxTokens };
}

export class AIProvider implements IAIProvider {
  private config: AIConfig;
  private logger?: Logger;

  constructor(config: AIConfig, logger?: Logger) {
    this.config = config;
    this.logger = logger;
  }

  async analyze(items: NewsItem[], options?: AnalysisOptions): Promise<AnalysisResult> {
    const maxNews = options?.maxNews ?? this.config.analysis.maxNews;
    const limited = items.slice(0, maxNews);
    const language = options?.language ?? this.config.analysis.language;

    const newsText = limited
      .map((item, i) => {
        const body = item.bodyText ? `\n   Body excerpt: ${item.bodyText.slice(0, 1600)}` : '';
        return `${i + 1}. [${item.sourceName}] ${item.title} (rank: #${item.rank})${body}`;
      })
      .join('\n');

    const userPrompt = `Analyze these ${limited.length} trending news items (respond in ${language}):\n\n${newsText}`;

    const result = await this.callAPI(DEFAULT_SYSTEM_PROMPT, userPrompt);
    return result;
  }

  async translate(content: string, targetLanguage: string): Promise<string> {
    const result = await this.callAPI(
      `You are a professional translator. Translate the following content to ${targetLanguage}. Preserve all formatting.`,
      content,
    );
    return result.content;
  }

  private async callAPI(systemPrompt: string, userPrompt: string): Promise<AnalysisResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);

    try {
      const url = `${this.config.apiBase.replace(/\/$/, '')}/chat/completions`;

      this.logger?.debug({ url, model: this.config.model }, 'Calling AI API');

      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify({
          model: this.config.model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          ...generationFields(this.config),
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`AI API error ${res.status}: ${errorText}`);
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string | null }; finish_reason?: string }>;
        usage?: { total_tokens?: number };
        model?: string;
      };

      const choice = data.choices?.[0];
      const content = choice?.message?.content;
      if (!content) {
        // A model that reaches max_tokens while still thinking stops without an answer.
        throw new Error(
          `AI API error: no text in the answer (finish_reason: ${choice?.finish_reason})`,
        );
      }
      const tokensUsed = data.usage?.total_tokens ?? 0;

      return {
        content,
        model: data.model ?? this.config.model,
        tokensUsed,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
