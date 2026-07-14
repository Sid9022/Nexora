import { app, BrowserWindow, ipcMain, globalShortcut, dialog, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { IPC } from '../shared/types';
import type { Settings, PendingConfirmation } from '../shared/types';
import { Orchestrator } from '../backend/orchestrator';
import { getSettings, updateSettings } from '../backend/storage/settings';
import { openDb } from '../backend/storage/db';
import { getRecentMessages } from '../backend/storage/history';

const isDev = process.env.NODE_ENV === 'development';

let mainWindow: BrowserWindow | null = null;
let orchestrator: Orchestrator | null = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 720,
    minHeight: 520,
    backgroundColor: '#12141A',
    show: false,
    title: 'Nexora',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function wireIpc() {
  ipcMain.handle(IPC.GET_SETTINGS, () => getSettings());
  ipcMain.handle(IPC.UPDATE_SETTINGS, (_e, patch: Partial<Settings>) => updateSettings(patch));
  ipcMain.handle(IPC.GET_HISTORY, () => getRecentMessages(200));

  ipcMain.handle(IPC.SEND_USER_MESSAGE, async (_e, text: string) => {
    if (!orchestrator) return { ok: false, error: 'orchestrator not ready' };
    await orchestrator.handleUserMessage(text);
    return { ok: true };
  });

  ipcMain.handle(IPC.CANCEL_RUN, () => {
    orchestrator?.cancelRun('user_cancel');
    return { ok: true };
  });

  ipcMain.handle(IPC.RESOLVE_CONFIRMATION, (_e, payload: { id: string; approve: boolean }) => {
    orchestrator?.resolveConfirmation(payload.id, payload.approve);
    return { ok: true };
  });

  ipcMain.handle(IPC.TOGGLE_WAKE_WORD, (_e, enabled: boolean) => {
    orchestrator?.setWakeWord(enabled);
    return { ok: true };
  });

  ipcMain.handle(IPC.START_LISTENING, async () => {
    return orchestrator?.startListening();
  });

  ipcMain.handle(IPC.STOP_LISTENING, () => {
    orchestrator?.stopListening();
    return { ok: true };
  });

  ipcMain.handle(IPC.PLAY_TTS, (_e, { text, lang }: { text: string; lang?: string }) => {
    return orchestrator?.speak(text, lang);
  });

  ipcMain.handle(IPC.KILL_SWITCH, () => {
    orchestrator?.killAll('user_kill_switch');
    return { ok: true };
  });
}

function registerHotkeys() {
  const settings = getSettings();
  try {
    globalShortcut.register(settings.killSwitchAccelerator || 'Control+Alt+Escape', () => {
      orchestrator?.killAll('hotkey');
      mainWindow?.webContents.send(IPC.STATUS_UPDATE, { flash: 'kill_switch' });
    });
  } catch (err) {
    console.warn('Kill switch hotkey registration failed:', err);
  }
}

function ensureDataDirs() {
  const userData = app.getPath('userData');
  const subdirs = ['db', 'logs', 'chrome-agent-profile', 'audio-tmp'];
  for (const d of subdirs) {
    const p = path.join(userData, d);
    if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
  }
}

app.whenReady().then(() => {
  ensureDataDirs();
  openDb();
  wireIpc();
  createWindow();

  orchestrator = new Orchestrator({
    emit: (channel, payload) => mainWindow?.webContents.send(channel, payload),
    onConfirmationNeeded: (req: PendingConfirmation) =>
      mainWindow?.webContents.send(IPC.CONFIRMATION_REQUEST, req),
    userDataDir: app.getPath('userData'),
  });

  registerHotkeys();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  orchestrator?.dispose();
});

process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err);
  if (mainWindow) {
    dialog.showErrorBox('Nexora — uncaught exception', String(err?.stack || err));
  }
});
