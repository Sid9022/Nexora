import { GoogleGenerativeAI, SchemaType, FunctionDeclarationSchema } from '@google/generative-ai';
import type { LLMProvider, LLMCallOptions, LLMResponse } from './types';
import { LLMProviderError } from './types';
import type { ToolSchema, JSONSchemaProperty, ToolCall } from '../../shared/types';
import { rid } from '../../shared/ids';

function mapType(t: JSONSchemaProperty['type']): SchemaType {
  switch (t) {
    case 'string':
      return SchemaType.STRING;
    case 'number':
      return SchemaType.NUMBER;
    case 'integer':
      return SchemaType.INTEGER;
    case 'boolean':
      return SchemaType.BOOLEAN;
    case 'array':
      return SchemaType.ARRAY;
    case 'object':
      return SchemaType.OBJECT;
    default:
      return SchemaType.STRING;
  }
}

function mapProperty(p: JSONSchemaProperty): Record<string, unknown> {
  const out: Record<string, unknown> = { type: mapType(p.type) };
  if (p.description) out.description = p.description;
  if (p.enum) out.enum = p.enum;
  if (p.items) out.items = mapProperty(p.items);
  if (p.properties) {
    const props: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(p.properties)) props[k] = mapProperty(v);
    out.properties = props;
  }
  if (p.required) out.required = p.required;
  return out;
}

function toGeminiTools(tools: ToolSchema[]) {
  return [
    {
      functionDeclarations: tools.map((t) => ({
        name: t.name,
        description: t.description,
        parameters: mapProperty(t.parameters as unknown as JSONSchemaProperty) as unknown as FunctionDeclarationSchema,
      })),
    },
  ];
}

export class GeminiProvider implements LLMProvider {
  name = 'gemini' as const;
  private apiKey: string;
  private modelName: string;

  constructor(apiKey: string, model = 'gemini-2.0-flash-exp') {
    this.apiKey = apiKey;
    this.modelName = model;
  }

  available(): boolean {
    return Boolean(this.apiKey);
  }

  async call(opts: LLMCallOptions): Promise<LLMResponse> {
    if (!this.apiKey) throw new LLMProviderError('Gemini API key not configured', 'gemini', false, false);

    const genAI = new GoogleGenerativeAI(this.apiKey);
    const model = genAI.getGenerativeModel({
      model: opts.model || this.modelName,
      systemInstruction: opts.system,
      tools: opts.tools?.length ? toGeminiTools(opts.tools) : undefined,
    });

    // Translate messages: Gemini uses parts with {text} or {functionResponse} or
    // {functionCall}. We keep the assistant tool_calls faithful.
    const contents = opts.messages.map((m) => {
      if (m.role === 'tool') {
        return {
          role: 'user',
          parts: [
            {
              functionResponse: {
                name: m.name || 'tool',
                response: safeParseJson(typeof m.content === 'string' ? m.content : ''),
              },
            },
          ],
        };
      }
      const role = m.role === 'assistant' ? 'model' : 'user';
      const parts: Record<string, unknown>[] = [];
      if (typeof m.content === 'string') {
        if (m.content) parts.push({ text: m.content });
      } else {
        for (const p of m.content) {
          if (p.type === 'text' && p.text) parts.push({ text: p.text });
          if (p.type === 'image') parts.push({ inlineData: { mimeType: p.mimeType, data: p.base64 } });
        }
      }
      if (m.role === 'assistant' && m.toolCalls?.length) {
        for (const tc of m.toolCalls) {
          parts.push({ functionCall: { name: tc.name, args: tc.args } });
        }
      }
      if (!parts.length) parts.push({ text: '' });
      return { role, parts };
    });

    try {
      const result = await model.generateContent({
        contents: contents as never,
        generationConfig: {
          maxOutputTokens: opts.maxTokens || 2048,
          temperature: opts.temperature ?? 0.7,
        },
      });
      const response = result.response;
      const textOut = safeText(response);
      const toolCalls: ToolCall[] = [];
      const calls = response.functionCalls?.() || [];
      for (const c of calls) {
        toolCalls.push({ id: rid('call'), name: c.name, args: (c.args || {}) as Record<string, unknown> });
      }
      return { text: textOut, toolCalls, raw: response };
    } catch (err: unknown) {
      const e = err as { status?: number; message?: string };
      const status = e.status;
      const message = e.message || 'Gemini error';
      const isQuota = status === 429 || /quota|rate/i.test(message);
      throw new LLMProviderError(message, 'gemini', isQuota || status === 503, isQuota, status);
    }
  }
}

function safeParseJson(s: string): unknown {
  if (!s) return {};
  try {
    return JSON.parse(s);
  } catch {
    return { output: s };
  }
}

function safeText(response: { text?: () => string }): string {
  try {
    return response.text?.() || '';
  } catch {
    return '';
  }
}
