import React, {
  createContext,
  useContext,
  useReducer,
  useCallback,
  useEffect,
  useRef,
} from 'react';
import type {
  ChatMessage,
  ActivityNode,
  PendingConfirmation,
  Settings,
  StatusSnapshot,
} from '../../shared/types';

// ---- State -------------------------------------------------------------------------

interface AppState {
  messages: ChatMessage[];
  activities: ActivityNode[];
  confirmations: PendingConfirmation[];
  status: StatusSnapshot;
  settings: Settings | null;
  streamingContent: string;
  isRunning: boolean;
}

const DEFAULT_STATUS: StatusSnapshot = {
  llmProvider: 'gemini',
  micState: 'idle',
  wakeWordArmed: false,
  phoneBridge: 'disconnected',
  browserWindowsOpen: 0,
  online: navigator.onLine,
};

const DEFAULT_STATE: AppState = {
  messages: [],
  activities: [],
  confirmations: [],
  status: DEFAULT_STATUS,
  settings: null,
  streamingContent: '',
  isRunning: false,
};

// ---- Actions -----------------------------------------------------------------------

type Action =
  | { type: 'ADD_MESSAGE'; payload: ChatMessage }
  | { type: 'UPSERT_ACTIVITY'; payload: ActivityNode }
  | { type: 'ADD_CONFIRMATION'; payload: PendingConfirmation }
  | { type: 'REMOVE_CONFIRMATION'; payload: string }
  | { type: 'STATUS_UPDATE'; payload: Partial<StatusSnapshot> }
  | { type: 'SETTINGS_LOADED'; payload: Settings }
  | { type: 'SETTINGS_UPDATE'; payload: Partial<Settings> }
  | { type: 'STREAM_CHUNK'; payload: string }
  | { type: 'STREAM_COMMIT'; payload: ChatMessage }
  | { type: 'SET_RUNNING'; payload: boolean }
  | { type: 'HISTORY_LOADED'; payload: ChatMessage[] };

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'HISTORY_LOADED':
      return { ...state, messages: action.payload };
    case 'ADD_MESSAGE':
      return { ...state, messages: [...state.messages, action.payload] };
    case 'UPSERT_ACTIVITY': {
      const idx = state.activities.findIndex((a) => a.id === action.payload.id);
      if (idx === -1) return { ...state, activities: [...state.activities, action.payload] };
      const next = [...state.activities];
      next[idx] = action.payload;
      return { ...state, activities: next };
    }
    case 'ADD_CONFIRMATION':
      return { ...state, confirmations: [...state.confirmations, action.payload] };
    case 'REMOVE_CONFIRMATION':
      return {
        ...state,
        confirmations: state.confirmations.filter((c) => c.id !== action.payload),
      };
    case 'STATUS_UPDATE':
      return { ...state, status: { ...state.status, ...action.payload } };
    case 'SETTINGS_LOADED':
      return { ...state, settings: action.payload };
    case 'SETTINGS_UPDATE':
      return {
        ...state,
        settings: state.settings ? { ...state.settings, ...action.payload } : null,
      };
    case 'STREAM_CHUNK':
      return { ...state, streamingContent: state.streamingContent + action.payload, isRunning: true };
    case 'STREAM_COMMIT':
      return {
        ...state,
        streamingContent: '',
        isRunning: false,
        messages: [...state.messages, action.payload],
      };
    case 'SET_RUNNING':
      return { ...state, isRunning: action.payload };
    default:
      return state;
  }
}

// ---- Context -----------------------------------------------------------------------

interface AppContextValue {
  state: AppState;
  dispatch: React.Dispatch<Action>;
  sendMessage: (text: string) => Promise<void>;
  resolveConfirmation: (id: string, approve: boolean) => void;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  killSwitch: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, DEFAULT_STATE);
  const nx = (window as any).nexora;
  const cleanupRefs = useRef<Array<() => void>>([]);

  // Subscribe to IPC events from main process
  useEffect(() => {
    const off: Array<() => void> = [];

    off.push(
      nx.onAssistantMessage((msg: ChatMessage) => {
        dispatch({ type: 'STREAM_COMMIT', payload: msg });
      }),
    );
    off.push(
      nx.onAssistantStream((chunk: string) => {
        dispatch({ type: 'STREAM_CHUNK', payload: chunk });
      }),
    );
    off.push(
      nx.onActivityUpdate((node: ActivityNode) => {
        dispatch({ type: 'UPSERT_ACTIVITY', payload: node });
      }),
    );
    off.push(
      nx.onConfirmation((req: PendingConfirmation) => {
        dispatch({ type: 'ADD_CONFIRMATION', payload: req });
      }),
    );
    off.push(
      nx.onStatus((snap: Partial<StatusSnapshot>) => {
        dispatch({ type: 'STATUS_UPDATE', payload: snap });
      }),
    );

    cleanupRefs.current = off;
    return () => off.forEach((fn) => fn());
  }, []);

  // Load initial data
  useEffect(() => {
    nx.getHistory().then((msgs: ChatMessage[]) => {
      dispatch({ type: 'HISTORY_LOADED', payload: msgs });
    });
    nx.getSettings().then((s: Settings) => {
      dispatch({ type: 'SETTINGS_LOADED', payload: s });
    });
  }, []);

  // Online/offline status
  useEffect(() => {
    const online = () => dispatch({ type: 'STATUS_UPDATE', payload: { online: true } });
    const offline = () => dispatch({ type: 'STATUS_UPDATE', payload: { online: false } });
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }, []);

  const sendMessage = useCallback(
    async (text: string) => {
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: text,
        createdAt: Date.now(),
      };
      dispatch({ type: 'ADD_MESSAGE', payload: userMsg });
      dispatch({ type: 'SET_RUNNING', payload: true });
      await nx.sendUserMessage(text);
    },
    [],
  );

  const resolveConfirmation = useCallback((id: string, approve: boolean) => {
    dispatch({ type: 'REMOVE_CONFIRMATION', payload: id });
    nx.resolveConfirmation(id, approve);
  }, []);

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    dispatch({ type: 'SETTINGS_UPDATE', payload: patch });
    await nx.updateSettings(patch);
  }, []);

  const killSwitch = useCallback(() => {
    nx.killSwitch();
    dispatch({ type: 'SET_RUNNING', payload: false });
  }, []);

  return (
    <AppContext.Provider
      value={{ state, dispatch, sendMessage, resolveConfirmation, updateSettings, killSwitch }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
