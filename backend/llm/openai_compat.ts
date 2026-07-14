import { fetch } from 'undici';
import type { LLMCallOptions, LLMResponse } from './types';
import { LLMProviderError } from './types';
import type { ToolSchema, ToolCall, LLMProviderName } from '../../shared/types';
import { rid } from '../../shared/ids';

interface OpenAICompatConfig {
  provider: LLMProviderName;
  endpoint: string;
  apiKey: string;
  defaultModel: string;
  extraHeaders?: Record<string, string>;
}

// Shared OpenAI-compatible chat.completions caller — used for MiniMax and OpenRouter.
// Only tool_calls are supported (no legacy function_call).
export async function openAICompatCall(cfg: OpenAICompatConfig, opts: LLMCallOptions): Promise<LLMResponse> {
  if (!cfg.apiKey) throw new LLMProviderError(`${cfg.provider} API key not configured`, cfg.provider, false, false);

  const messages: Record<string, unknown>[] = [{ role: 'system', content: opts.system }];
  for (const m of opts.messages) {
    if (m.role === 'tool') {
      messages.push({
        role: 'tool',
        tool_call_id: m.toolCallId,
        name: m.name,
        content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content),
      });
      continue;
    }
    if (m.role === 'assistant' && m.toolCalls?.length) {
      messages.push({
        role: 'assistant',
        content: typeof m.content === 'string' ? m.content : '',
        tool_calls: m.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: { name: tc.name, arguments: JSON.stringify(tc.args) },
        })),
      });
      continue;
    }
    if (typeof m.content === 'string') {
      messages.push({ role: m.role, content: m.content });
    } else {
      // Multimodal: OpenAI-style content array
      messages.push({
        role: m.role,
        content: m.content.map((p) =>
          p.type === 'text'
            ? { type: 'text', text: p.text }
            : { type: 'image_url', image_url: { url: `data:${p.mimeType};base64,${p.base64}` } }
        ),
      });
    }
  }

  const tools = opts.tools?.map((t: ToolSchema) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));

  const body = {
    model: opts.model || cfg.defaultModel,
    messages,
    tools,
    tool_choice: tools?.length ? 'auto' : undefined,
    temperature: opts.temperature ?? 0.7,
    max_tokens: opts.maxTokens || 2048,
  };

  const resp = await fetch(cfg.endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${cfg.apiKey}`,
      ...(cfg.extraHeaders || {}),
    },
    body: JSON.stringify(body),
    signal: opts.signal,
  });

  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    const isQuota = resp.status === 429 || /quota|rate|insufficient|billing/i.test(text);
    const retryable = isQuota || resp.status === 503 || resp.status === 502 || resp.status === 504;
    throw new LLMProviderError(`${cfg.provider} ${resp.status}: ${text.slice(0, 400)}`, cfg.provider, retryable, isQuota, resp.status);
  }

  const json = (await resp.json()) as {
    choices?: { message?: { content?: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] } }[];
  };
  const msg = json.choices?.[0]?.message;
  const text = typeof msg?.content === 'string' ? msg.content : '';
  const toolCalls: ToolCall[] = [];
  for (const tc of msg?.tool_calls || []) {
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(tc.function.arguments || '{}');
    } catch {
      args = { _raw: tc.function.arguments };
    }
    toolCalls.push({ id: tc.id || rid('call'), name: tc.function.name, args });
  }
  return { text, toolCalls, raw: json };
}
