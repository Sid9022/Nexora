import { getDb } from './db';
import type { ChatMessage, ActivityNode } from '../../shared/types';

export function saveMessage(m: ChatMessage) {
  getDb()
    .prepare(
      'INSERT INTO messages(id, role, content, tool_call_id, created_at) VALUES(?,?,?,?,?)'
    )
    .run(m.id, m.role, m.content, m.toolCallId || null, m.createdAt);
}

export function getRecentMessages(limit = 100): ChatMessage[] {
  const rows = getDb()
    .prepare(
      'SELECT id, role, content, tool_call_id as toolCallId, created_at as createdAt FROM messages ORDER BY created_at DESC LIMIT ?'
    )
    .all(limit) as ChatMessage[];
  return rows.reverse();
}

export function upsertActivity(n: ActivityNode) {
  getDb()
    .prepare(
      `INSERT INTO activity(id, category, label, detail, status, provider, tool_call_id, created_at, updated_at)
       VALUES(?,?,?,?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET
         status=excluded.status,
         detail=excluded.detail,
         provider=excluded.provider,
         updated_at=excluded.updated_at`
    )
    .run(
      n.id,
      n.category,
      n.label,
      n.detail || null,
      n.status,
      n.provider || null,
      n.toolCallId || null,
      n.createdAt,
      n.updatedAt
    );
}

export function saveToolRun(id: string, name: string, args: unknown, ok: boolean, result: string) {
  getDb()
    .prepare(
      'INSERT INTO tool_runs(id, name, args, ok, result, created_at) VALUES(?,?,?,?,?,?)'
    )
    .run(id, name, JSON.stringify(args), ok ? 1 : 0, result, Date.now());
}
