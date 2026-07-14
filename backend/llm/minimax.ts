import type { LLMProvider, LLMCallOptions, LLMResponse } from './types';
import { openAICompatCall } from './openai_compat';

export class MiniMaxProvider implements LLMProvider {
  name = 'minimax' as const;
  private apiKey: string;
  private modelName: string;

  constructor(apiKey: string, model = 'MiniMax-M2') {
    this.apiKey = apiKey;
    this.modelName = model;
  }

  available(): boolean {
    return Boolean(this.apiKey);
  }

  call(opts: LLMCallOptions): Promise<LLMResponse> {
    return openAICompatCall(
      {
        provider: 'minimax',
        endpoint: 'https://api.minimax.io/v1/text/chatcompletion_v2',
        apiKey: this.apiKey,
        defaultModel: this.modelName,
      },
      opts
    );
  }
}
