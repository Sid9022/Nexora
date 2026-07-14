import type { LLMProvider, LLMCallOptions, LLMResponse } from './types';
import { openAICompatCall } from './openai_compat';

// Default to a free model on OpenRouter that supports tool-calling. This is a
// setting you should verify against OpenRouter's live model list; the router
// falls through cleanly if it doesn't.
const DEFAULT_MODEL = 'openai/gpt-oss-20b:free';

export class OpenRouterProvider implements LLMProvider {
  name = 'openrouter' as const;
  private apiKey: string;
  private modelName: string;

  constructor(apiKey: string, model = DEFAULT_MODEL) {
    this.apiKey = apiKey;
    this.modelName = model;
  }

  available(): boolean {
    return Boolean(this.apiKey);
  }

  call(opts: LLMCallOptions): Promise<LLMResponse> {
    return openAICompatCall(
      {
        provider: 'openrouter',
        endpoint: 'https://openrouter.ai/api/v1/chat/completions',
        apiKey: this.apiKey,
        defaultModel: this.modelName,
        extraHeaders: {
          'HTTP-Referer': 'https://github.com/veeru/nexora',
          'X-Title': 'Nexora Desktop Agent',
        },
      },
      opts
    );
  }
}
