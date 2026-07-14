import type { ToolSchema, ToolCall, LLMProviderName } from '../../shared/types';

// Provider-agnostic message shape used by the orchestrator. Each provider
// translates to/from its own wire format.

export type LLMRole = 'system' | 'user' | 'assistant' | 'tool';

export interface LLMTextPart {
  type: 'text';
  text: string;
}

export interface LLMImagePart {
  type: 'image';
  mimeType: string;
  base64: string;
}

export type LLMPart = LLMTextPart | LLMImagePart;

export interface LLMMessage {
  role: LLMRole;
  content: string | LLMPart[];
  toolCalls?: ToolCall[];
  toolCallId?: string; // set on role=tool
  name?: string; // tool name when role=tool
}

export interface LLMCallOptions {
  system: string;
  messages: LLMMessage[];
  tools?: ToolSchema[];
  model?: string;
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
}

export interface LLMResponse {
  text: string;
  toolCalls: ToolCall[];
  raw?: unknown;
}

export class LLMProviderError extends Error {
  constructor(
    message: string,
    public readonly provider: LLMProviderName,
    public readonly retryable: boolean,
    public readonly isQuota: boolean,
    public readonly status?: number
  ) {
    super(message);
  }
}

export interface LLMProvider {
  name: LLMProviderName;
  available(): boolean;
  call(opts: LLMCallOptions): Promise<LLMResponse>;
}
