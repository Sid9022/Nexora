import path from 'node:path';
import { app } from 'electron';
import Database from 'better-sqlite3';

let db: Database.Database | null = null;

export function openDb(): Database.Database {
  if (db) return db;
  const file = path.join(app.getPath('userData'), 'db', 'nexora.sqlite');
  db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      tool_call_id TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_messages_created ON messages(created_at);

    CREATE TABLE IF NOT EXISTS activity (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      label TEXT NOT NULL,
      detail TEXT,
      status TEXT NOT NULL,
      provider TEXT,
      tool_call_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_activity_created ON activity(created_at);

    CREATE TABLE IF NOT EXISTS tool_runs (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      args TEXT NOT NULL,
      ok INTEGER NOT NULL,
      result TEXT,
      created_at INTEGER NOT NULL
    );
  `);

  return db;
}

export function getDb(): Database.Database {
  if (!db) return openDb();
  return db;
}
