// Shared types used by both the Electron main process and the React renderer.
// Kept dependency-free so it can be imported from either side without pulling in
// Node or DOM globals.

export type Role = 'user' | 'assistant' | 'system' | 'tool';

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  createdAt: number;
  toolCallId?: string;
}

export type LLMProviderName = 'gemini' | 'minimax' | 'openrouter';

export type PersonaMode = 'friend' | 'formal';

export interface Settings {
  geminiApiKey: string;
  minimaxApiKey: string;
  minimaxGroupId: string;
  openrouterApiKey: string;
  personaMode: PersonaMode;
  wakeWordEnabled: boolean;
  wakeWordLabel: string;
  enabledTools: Record<string, boolean>;
  safeFolder: string; // moves outside this folder require confirmation
  killSwitchAccelerator: string;
  chromeUserDataDir: string;
  chromeExecutable: string;
  frejunDialUrl: string;
  cliqUrl: string;
  zohoMailUrl: string;
  antigravityCli: string;
}

// ---- Tool schema (provider-agnostic) ------------------------------------------------

export interface JSONSchemaProperty {
  type: 'string' | 'number' | 'integer' | 'boolean' | 'object' | 'array';
  description?: string;
  enum?: string[];
  items?: JSONSchemaProperty;
  properties?: Record<string, JSONSchemaProperty>;
  required?: string[];
}

export interface ToolSchema {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, JSONSchemaProperty>;
    required: string[];
  };
  requiresConfirmation?: boolean;
  category: ToolCategory;
}

export type ToolCategory =
  | 'file'
  | 'app'
  | 'input'
  | 'browser'
  | 'web'
  | 'phone'
  | 'comms'
  | 'code_agent'
  | 'system';

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface ToolResult {
  toolCallId: string;
  name: string;
  ok: boolean;
  content: string; // JSON-stringified payload the LLM will read back
  imageBase64?: string; // for vision-fallback screenshots etc.
}

// ---- Activity Spine -----------------------------------------------------------------

export type ActivityStatus = 'pending' | 'running' | 'done' | 'error' | 'awaiting_confirmation';

export interface ActivityNode {
  id: string;
  createdAt: number;
  updatedAt: number;
  category: ToolCategory | 'llm' | 'system';
  label: string;
  detail?: string;
  status: ActivityStatus;
  provider?: LLMProviderName;
  toolCallId?: string;
}

// ---- Confirmation gate --------------------------------------------------------------

export interface PendingConfirmation {
  id: string;
  toolName: string;
  humanSummary: string;
  args: Record<string, unknown>;
  createdAt: number;
}

// ---- IPC channels -------------------------------------------------------------------

export const IPC = {
  // Renderer → Main
  SEND_USER_MESSAGE: 'chat:send',
  CANCEL_RUN: 'chat:cancel',
  RESOLVE_CONFIRMATION: 'confirm:resolve',
  GET_SETTINGS: 'settings:get',
  UPDATE_SETTINGS: 'settings:update',
  GET_HISTORY: 'history:get',
  TOGGLE_WAKE_WORD: 'voice:wake-toggle',
  START_LISTENING: 'voice:listen',
  STOP_LISTENING: 'voice:stop',
  PLAY_TTS: 'voice:tts',
  KILL_SWITCH: 'system:kill',
  // Main → Renderer
  ASSISTANT_MESSAGE: 'chat:assistant',
  ASSISTANT_STREAM: 'chat:stream',
  ACTIVITY_UPDATE: 'activity:update',
  CONFIRMATION_REQUEST: 'confirm:request',
  STATUS_UPDATE: 'status:update',
} as const;

export interface StatusSnapshot {
  llmProvider: LLMProviderName;
  llmFallbackReason?: string;
  micState: 'idle' | 'listening' | 'thinking' | 'responding';
  wakeWordArmed: boolean;
  phoneBridge: 'disconnected' | 'connecting' | 'connected';
  browserWindowsOpen: number;
  online: boolean;
}
