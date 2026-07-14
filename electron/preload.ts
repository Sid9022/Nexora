import { contextBridge, ipcRenderer } from 'electron';
import { IPC } from '../shared/types';

// Whitelisted, promise-based IPC surface exposed to the renderer as `window.nexora`.
// The renderer never sees Node globals — only these functions.

const invoke = <T = unknown>(channel: string, ...args: unknown[]) =>
  ipcRenderer.invoke(channel, ...args) as Promise<T>;

const on = (channel: string, cb: (...args: unknown[]) => void) => {
  const listener = (_: unknown, ...args: unknown[]) => cb(...args);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('nexora', {
  sendUserMessage: (text: string) => invoke(IPC.SEND_USER_MESSAGE, text),
  cancelRun: () => invoke(IPC.CANCEL_RUN),
  resolveConfirmation: (id: string, approve: boolean) =>
    invoke(IPC.RESOLVE_CONFIRMATION, { id, approve }),
  getSettings: () => invoke(IPC.GET_SETTINGS),
  updateSettings: (patch: Record<string, unknown>) => invoke(IPC.UPDATE_SETTINGS, patch),
  getHistory: () => invoke(IPC.GET_HISTORY),
  toggleWakeWord: (enabled: boolean) => invoke(IPC.TOGGLE_WAKE_WORD, enabled),
  startListening: () => invoke(IPC.START_LISTENING),
  stopListening: () => invoke(IPC.STOP_LISTENING),
  playTts: (text: string, lang?: string) => invoke(IPC.PLAY_TTS, { text, lang }),
  killSwitch: () => invoke(IPC.KILL_SWITCH),

  onAssistantMessage: (cb: (m: unknown) => void) => on(IPC.ASSISTANT_MESSAGE, cb as never),
  onAssistantStream: (cb: (chunk: unknown) => void) => on(IPC.ASSISTANT_STREAM, cb as never),
  onActivityUpdate: (cb: (node: unknown) => void) => on(IPC.ACTIVITY_UPDATE, cb as never),
  onConfirmation: (cb: (req: unknown) => void) => on(IPC.CONFIRMATION_REQUEST, cb as never),
  onStatus: (cb: (s: unknown) => void) => on(IPC.STATUS_UPDATE, cb as never),
});
