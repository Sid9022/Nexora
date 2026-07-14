import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import type {
  ActivityNode,
  ActivityStatus,
  ChatMessage,
  PendingConfirmation,
  StatusSnapshot,
  ToolCategory,
  ToolCall,
  ToolResult,
} from '../shared/types';
import { IPC } from '../shared/types';
import { rid } from '../shared/ids';
import { LLMRouter } from './llm/router';
import { GeminiProvider } from './llm/gemini';
import { MiniMaxProvider } from './llm/minimax';
import { OpenRouterProvider } from './llm/openrouter';
import type { LLMMessage } from './llm/types';
import { buildToolRegistry, ToolRegistry } from './tools';
import { getSettings, updateSettings } from './storage/settings';
import { saveMessage, upsertActivity, saveToolRun, getRecentMessages } from './storage/history';
import { openWindowsCount, closeAllWindows } from './tools/browser_control';
import { VoicePipeline } from './voice/pipeline';

interface OrchestratorOpts {
  emit: (channel: string, payload: unknown) => void;
  onConfirmationNeeded: (req: PendingConfirmation) => void;
  userDataDir: string;
}

interface PendingResolver {
  resolve: (approve: boolean) => void;
}

const MAX_TOOL_ITERATIONS = 12;
const HISTORY_TAIL = 24;

export class Orchestrator {
  private router: LLMRouter;
  private registry: ToolRegistry;
  private conversation: LLMMessage[] = [];
  private pendingConfirms = new Map<string, PendingResolver>();
  private currentAbort: AbortController | null = null;
  private wakeWordEnabled = false;
  private voice: VoicePipeline;
  private status: StatusSnapshot = {
    llmProvider: 'gemini',
    micState: 'idle',
    wakeWordArmed: false,
    phoneBridge: 'disconnected',
    browserWindowsOpen: 0,
    online: true,
  };

  constructor(private opts: OrchestratorOpts) {
    this.registry = buildToolRegistry();
    this.router = this.buildRouter();
    this.hydrateConversation();
    this.voice = new VoicePipeline({
      onTranscript: (text) => this.handleUserMessage(text),
      onWake: () => {
        this.updateStatus({ micState: 'listening' });
        this.emitActivityLog('system', 'Wake word triggered', 'running');
      },
      onStateChange: (mic) => this.updateStatus({ micState: mic }),
    });
    this.updateStatus({
      llmProvider: this.router.currentProvider || 'gemini',
      browserWindowsOpen: 0,
      online: true,
    });
  }

  private buildRouter(): LLMRouter {
    const s = getSettings();
    const providers = [
      new GeminiProvider(s.geminiApiKey),
      new MiniMaxProvider(s.minimaxApiKey),
      new OpenRouterProvider(s.openrouterApiKey),
    ];
    return new LLMRouter(providers, {
      onSwitch: (from, to, reason) => {
        this.emitActivityLog('llm', `LLM switched: ${from} → ${to}`, 'done', reason);
        this.updateStatus({ llmProvider: to, llmFallbackReason: reason });
      },
      onError: (provider, err) => {
        this.emitActivityLog('llm', `${provider} error`, 'error', err.message);
      },
      onSuccess: (provider) => {
        if (this.status.llmProvider !== provider) {
          this.updateStatus({ llmProvider: provider });
        }
      },
    });
  }

  private hydrateConversation() {
    const past = getRecentMessages(HISTORY_TAIL);
    this.conversation = past.map((m) => this.chatToLLM(m));
  }

  private chatToLLM(m: ChatMessage): LLMMessage {
    if (m.role === 'tool') {
      return { role: 'tool', content: m.content, toolCallId: m.toolCallId, name: m.toolCallId };
    }
    return { role: m.role, content: m.content };
  }

  private readPersona(): string {
    const s = getSettings();
    const primaryPath = app
      ? path.join(process.resourcesPath || app.getAppPath(), 'backend', 'persona.md')
      : path.join(process.cwd(), 'backend', 'persona.md');
    const fallback = path.join(process.cwd(), 'backend', 'persona.md');
    const candidates = [primaryPath, fallback, path.join(app.getAppPath(), 'backend', 'persona.md')];
    for (const p of candidates) {
      try {
        if (fs.existsSync(p)) {
          const raw = fs.readFileSync(p, 'utf8');
          return `${raw}\n\n---\nActive persona mode: **${s.personaMode}**.\nActive OS: Windows. Current safe folder: ${s.safeFolder}.`;
        }
      } catch {}
    }
    return `You are Nexora, a Windows desktop AI assistant. Persona mode: ${s.personaMode}. Match the user's language (Hindi/English/Hinglish).`;
  }

  // ---- Public API used by IPC handlers ----------------------------------------------

  async handleUserMessage(text: string) {
    if (!text?.trim()) return;
    const userMsg: ChatMessage = { id: rid('m'), role: 'user', content: text.trim(), createdAt: Date.now() };
    saveMessage(userMsg);
    this.emitAssistant(userMsg);
    this.conversation.push({ role: 'user', content: userMsg.content });

    this.currentAbort?.abort();
    this.currentAbort = new AbortController();
    this.updateStatus({ micState: 'thinking' });

    try {
      await this.runLoop(this.currentAbort.signal);
    } catch (err) {
      const message = (err as Error)?.message || String(err);
      this.emitActivityLog('llm', 'Run failed', 'error', message);
      const errMsg: ChatMessage = {
        id: rid('m'),
        role: 'assistant',
        content: `⚠️ Something went wrong: ${message}`,
        createdAt: Date.now(),
      };
      saveMessage(errMsg);
      this.emitAssistant(errMsg);
    } finally {
      this.updateStatus({ micState: 'idle' });
    }
  }

  cancelRun(reason: string) {
    this.currentAbort?.abort(reason);
    this.emitActivityLog('llm', 'Run cancelled', 'error', reason);
  }

  resolveConfirmation(id: string, approve: boolean) {
    const p = this.pendingConfirms.get(id);
    if (!p) return;
    this.pendingConfirms.delete(id);
    p.resolve(approve);
  }

  async setWakeWord(enabled: boolean) {
    this.wakeWordEnabled = enabled;
    updateSettings({ wakeWordEnabled: enabled });
    if (enabled) await this.voice.startWakeWord();
    else await this.voice.stopWakeWord();
    this.updateStatus({ wakeWordArmed: enabled });
  }

  async startListening() {
    this.updateStatus({ micState: 'listening' });
    return this.voice.recordAndTranscribe();
  }

  stopListening() {
    this.voice.stopRecording();
    this.updateStatus({ micState: 'idle' });
  }

  async speak(text: string, lang?: string) {
    this.updateStatus({ micState: 'responding' });
    try {
      return await this.voice.speak(text, lang);
    } finally {
      this.updateStatus({ micState: 'idle' });
    }
  }

  killAll(reason: string) {
    this.currentAbort?.abort(reason);
    this.voice.stopWakeWord();
    this.voice.stopRecording();
    closeAllWindows();
    this.emitActivityLog('system', 'Kill switch triggered', 'done', reason);
    this.updateStatus({ micState: 'idle', wakeWordArmed: false, browserWindowsOpen: 0 });
  }

  dispose() {
    this.currentAbort?.abort('dispose');
    this.voice.dispose();
    closeAllWindows();
  }

  // ---- Core loop --------------------------------------------------------------------

  private async runLoop(signal: AbortSignal) {
    const s = getSettings();
    const tools = this.registry.schemasFor(s.enabledTools);
    const system = this.readPersona();

    for (let i = 0; i < MAX_TOOL_ITERATIONS; i++) {
      if (signal.aborted) throw new Error('Run cancelled');

      const llmNodeId = this.emitActivityLog('llm', `Calling LLM (iteration ${i + 1})`, 'running');
      let response;
      try {
        response = await this.router.call({
          system,
          messages: this.conversation.slice(-40),
          tools,
          signal,
        });
      } catch (err) {
        this.updateActivity(llmNodeId, { status: 'error', detail: (err as Error).message });
        throw err;
      }
      this.updateActivity(llmNodeId, { status: 'done', provider: response.provider, detail: response.provider });

      // Persist assistant turn (text + tool_calls, if any)
      const asstMsg: ChatMessage = {
        id: rid('m'),
        role: 'assistant',
        content: response.text || '',
        createdAt: Date.now(),
      };
      if (response.text) {
        saveMessage(asstMsg);
        this.emitAssistant(asstMsg);
        this.updateStatus({ micState: 'responding' });
        // Speak the response (persona already strips markdown intent inside voice pipeline)
        this.voice.speakBackground(response.text).catch(() => undefined);
      }

      this.conversation.push({
        role: 'assistant',
        content: response.text || '',
        toolCalls: response.toolCalls.length ? response.toolCalls : undefined,
      });

      if (!response.toolCalls.length) {
        // Done — model returned final text.
        return;
      }

      // Execute each tool call sequentially so confirmation gates are serial.
      for (const call of response.toolCalls) {
        if (signal.aborted) throw new Error('Run cancelled');
        const result = await this.executeTool(call, signal);
        saveToolRun(call.id, call.name, call.args, result.ok, result.content);
        const summaryContent = result.imageBase64
          ? JSON.parse(result.content || '{}')
          : safeParse(result.content);
        this.conversation.push({
          role: 'tool',
          name: call.name,
          toolCallId: call.id,
          content: JSON.stringify(summaryContent).slice(0, 20_000),
        });
        const toolMsg: ChatMessage = {
          id: rid('m'),
          role: 'tool',
          content: JSON.stringify({ tool: call.name, ok: result.ok, result: summaryContent }, null, 2),
          toolCallId: call.id,
          createdAt: Date.now(),
        };
        saveMessage(toolMsg);
        this.emitAssistant(toolMsg);
      }
      this.updateStatus({ browserWindowsOpen: openWindowsCount() });
    }

    // Guardrail: LLM kept calling tools. Bail out and tell it explicitly.
    this.emitActivityLog('llm', 'Tool iteration limit hit', 'error', `Stopped after ${MAX_TOOL_ITERATIONS} tool cycles`);
    const capMsg: ChatMessage = {
      id: rid('m'),
      role: 'assistant',
      content: '⚠️ Stopped after too many tool calls. Ask me to continue if needed.',
      createdAt: Date.now(),
    };
    saveMessage(capMsg);
    this.emitAssistant(capMsg);
  }

  private async executeTool(call: ToolCall, signal: AbortSignal): Promise<ToolResult> {
    const s = getSettings();
    const toolSchemas = this.registry.schemasFor(s.enabledTools);
    const schema = toolSchemas.find((t) => t.name === call.name);
    const category: ToolCategory | 'system' = schema?.category || 'system';
    const nodeId = this.emitActivityLog(category, call.name, 'running', shortArgs(call.args));

    const requestConfirmation = async (toolName: string, args: Record<string, unknown>, summary: string) => {
      const id = rid('confirm');
      this.updateActivity(nodeId, { status: 'awaiting_confirmation', detail: summary });
      this.opts.onConfirmationNeeded({
        id,
        toolName,
        humanSummary: summary,
        args,
        createdAt: Date.now(),
      });
      return new Promise<boolean>((resolve) => {
        this.pendingConfirms.set(id, { resolve });
      });
    };

    const result = await this.registry.run(call, {
      settings: s,
      userDataDir: this.opts.userDataDir,
      requestConfirmation,
      emitActivity: (partial) => this.emitActivityLog(partial.category, partial.label, partial.status, partial.detail),
      updateActivity: (id, patch) => this.updateActivity(id, patch),
      signal,
    });
    this.updateActivity(nodeId, {
      status: result.ok ? 'done' : 'error',
      detail: result.ok ? undefined : truncate(result.content, 200),
    });
    return result;
  }

  // ---- Emitters ---------------------------------------------------------------------

  private emitAssistant(m: ChatMessage) {
    this.opts.emit(IPC.ASSISTANT_MESSAGE, m);
  }

  private emitActivityLog(
    category: ToolCategory | 'llm' | 'system',
    label: string,
    status: ActivityStatus,
    detail?: string,
    provider?: import('../shared/types').LLMProviderName
  ): string {
    const now = Date.now();
    const node: ActivityNode = {
      id: rid('act'),
      category,
      label,
      detail,
      status,
      provider,
      createdAt: now,
      updatedAt: now,
    };
    upsertActivity(node);
    this.opts.emit(IPC.ACTIVITY_UPDATE, node);
    return node.id;
  }

  private updateActivity(id: string, patch: Partial<ActivityNode>) {
    const merged: ActivityNode = {
      id,
      category: 'system',
      label: '',
      status: 'done',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      ...patch,
    };
    upsertActivity(merged);
    this.opts.emit(IPC.ACTIVITY_UPDATE, merged);
  }

  private updateStatus(patch: Partial<StatusSnapshot>) {
    this.status = { ...this.status, ...patch };
    this.opts.emit(IPC.STATUS_UPDATE, this.status);
  }
}

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return { output: s };
  }
}

function shortArgs(a: Record<string, unknown>): string {
  const s = JSON.stringify(a);
  return s.length > 140 ? s.slice(0, 140) + '…' : s;
}

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + '…' : s;
}
