import type { ToolSchema, ToolCall, ToolResult, Settings } from '../../shared/types';

export interface ToolCtx {
  settings: Settings;
  userDataDir: string;
  requestConfirmation: (toolName: string, args: Record<string, unknown>, humanSummary: string) => Promise<boolean>;
  emitActivity: (partial: Partial<import('../../shared/types').ActivityNode> & { label: string; category: import('../../shared/types').ToolCategory | 'llm' | 'system'; status: import('../../shared/types').ActivityStatus }) => string;
  updateActivity: (id: string, patch: Partial<import('../../shared/types').ActivityNode>) => void;
  signal: AbortSignal;
}

export type ToolHandler = (args: Record<string, unknown>, ctx: ToolCtx) => Promise<{ ok: boolean; content: unknown; imageBase64?: string }>;

export interface RegisteredTool {
  schema: ToolSchema;
  handler: ToolHandler;
}

export class ToolRegistry {
  private tools = new Map<string, RegisteredTool>();

  register(t: RegisteredTool) {
    this.tools.set(t.schema.name, t);
  }

  bulkRegister(list: RegisteredTool[]) {
    for (const t of list) this.register(t);
  }

  schemasFor(enabled: Record<string, boolean>): ToolSchema[] {
    const out: ToolSchema[] = [];
    for (const t of this.tools.values()) {
      // Group toggle by the module name — see index.ts categories → module map.
      const moduleKey = toolCategoryToModule(t.schema.category);
      if (enabled[moduleKey] === false) continue;
      out.push(t.schema);
    }
    return out;
  }

  async run(call: ToolCall, ctx: ToolCtx): Promise<ToolResult> {
    const t = this.tools.get(call.name);
    if (!t) {
      return {
        toolCallId: call.id,
        name: call.name,
        ok: false,
        content: JSON.stringify({ error: `Unknown tool: ${call.name}` }),
      };
    }
    try {
      const res = await t.handler(call.args, ctx);
      return {
        toolCallId: call.id,
        name: call.name,
        ok: res.ok,
        content: typeof res.content === 'string' ? res.content : JSON.stringify(res.content ?? {}),
        imageBase64: res.imageBase64,
      };
    } catch (err) {
      return {
        toolCallId: call.id,
        name: call.name,
        ok: false,
        content: JSON.stringify({ error: (err as Error).message || String(err) }),
      };
    }
  }
}

function toolCategoryToModule(cat: import('../../shared/types').ToolCategory): string {
  switch (cat) {
    case 'file':
      return 'file_ops';
    case 'app':
      return 'app_control';
    case 'input':
      return 'input_control';
    case 'browser':
      return 'browser_control';
    case 'web':
      return 'web_research';
    case 'phone':
      return 'phone_bridge';
    case 'comms':
      return 'comms_integrations';
    case 'code_agent':
      return 'code_agent_control';
    case 'system':
      return 'system_ops';
  }
}
