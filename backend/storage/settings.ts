import path from 'node:path';
import { app } from 'electron';
import { getDb } from './db';
import type { Settings } from '../../shared/types';

let cache: Settings | null = null;

function defaults(): Settings {
  const home = app.getPath('home');
  const chromeUserDataDefault = path.join(home, 'AppData', 'Local', 'Google', 'Chrome', 'User Data');
  return {
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    minimaxApiKey: process.env.MINIMAX_API_KEY || '',
    minimaxGroupId: process.env.MINIMAX_GROUP_ID || '',
    openrouterApiKey: process.env.OPENROUTER_API_KEY || '',
    personaMode: 'friend',
    wakeWordEnabled: false,
    wakeWordLabel: 'Hey Nexora',
    enabledTools: {
      file_ops: true,
      app_control: true,
      input_control: true,
      browser_control: true,
      web_research: true,
      phone_bridge: true,
      code_agent_control: true,
      system_ops: true,
      comms_integrations: true,
    },
    safeFolder: path.join(home, 'Downloads', 'Nexora-Safe'),
    killSwitchAccelerator: 'Control+Alt+Escape',
    chromeUserDataDir: chromeUserDataDefault,
    chromeExecutable: '',
    frejunDialUrl: 'https://app.frejun.com/dial',
    cliqUrl: 'https://cliq.zoho.com',
    zohoMailUrl: 'https://mail.zoho.com',
    antigravityCli: 'agy',
  };
}

export function getSettings(): Settings {
  if (cache) return cache;
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];
  const stored: Record<string, unknown> = {};
  for (const r of rows) {
    try {
      stored[r.key] = JSON.parse(r.value);
    } catch {
      stored[r.key] = r.value;
    }
  }
  cache = { ...defaults(), ...(stored as Partial<Settings>) };
  return cache;
}

export function updateSettings(patch: Partial<Settings>): Settings {
  const current = getSettings();
  const next = { ...current, ...patch };
  const db = getDb();
  const stmt = db.prepare(
    'INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );
  const tx = db.transaction(() => {
    for (const [k, v] of Object.entries(patch)) {
      stmt.run(k, JSON.stringify(v));
    }
  });
  tx();
  cache = next;
  return next;
}
