import fs from 'node:fs/promises';
import path from 'node:path';
import type { RegisteredTool } from './registry';

function inSafeFolder(target: string, safe: string): boolean {
  const rel = path.relative(safe, target);
  return !rel.startsWith('..') && !path.isAbsolute(rel);
}

function normalize(p: string): string {
  return path.resolve(p.replace(/^~/, process.env.HOME || process.env.USERPROFILE || ''));
}

export const fileOpsTools: RegisteredTool[] = [
  {
    schema: {
      name: 'file_list_dir',
      description: "List the entries in a directory. Returns [{name, isDir, size, mtime}].",
      category: 'file',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: 'Absolute or ~-relative directory path.' } },
        required: ['path'],
      },
    },
    async handler(args) {
      const p = normalize(String(args.path));
      const entries = await fs.readdir(p, { withFileTypes: true });
      const out = await Promise.all(
        entries.map(async (e) => {
          const full = path.join(p, e.name);
          const stat = await fs.stat(full).catch(() => null);
          return { name: e.name, isDir: e.isDirectory(), size: stat?.size ?? 0, mtime: stat?.mtimeMs ?? 0 };
        })
      );
      return { ok: true, content: { path: p, entries: out } };
    },
  },
  {
    schema: {
      name: 'file_read',
      description: 'Read a text file and return its contents. Refuses files over 512KB.',
      category: 'file',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string' } },
        required: ['path'],
      },
    },
    async handler(args) {
      const p = normalize(String(args.path));
      const stat = await fs.stat(p);
      if (stat.size > 512 * 1024) {
        return { ok: false, content: { error: `File too large: ${stat.size} bytes` } };
      }
      const buf = await fs.readFile(p, 'utf8');
      return { ok: true, content: { path: p, size: stat.size, text: buf } };
    },
  },
  {
    schema: {
      name: 'file_write',
      description: 'Write text to a file. Overwrites if it exists — requires confirmation if the file already exists outside the safe folder.',
      category: 'file',
      requiresConfirmation: true,
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string' },
          content: { type: 'string' },
        },
        required: ['path', 'content'],
      },
    },
    async handler(args, ctx) {
      const p = normalize(String(args.path));
      const content = String(args.content ?? '');
      const exists = await fs.stat(p).then(() => true).catch(() => false);
      if (exists && !inSafeFolder(p, ctx.settings.safeFolder)) {
        const ok = await ctx.requestConfirmation('file_write', args, `Overwrite existing file: ${p}`);
        if (!ok) return { ok: false, content: { skipped: true, reason: 'user_denied' } };
      }
      await fs.mkdir(path.dirname(p), { recursive: true });
      await fs.writeFile(p, content, 'utf8');
      return { ok: true, content: { wrote: p, bytes: content.length } };
    },
  },
  {
    schema: {
      name: 'file_create_folder',
      description: 'Create a folder (recursive). No confirmation needed.',
      category: 'file',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string' } },
        required: ['path'],
      },
    },
    async handler(args) {
      const p = normalize(String(args.path));
      await fs.mkdir(p, { recursive: true });
      return { ok: true, content: { created: p } };
    },
  },
  {
    schema: {
      name: 'file_move',
      description: 'Move / rename a file or folder. Confirmation required if destination is outside the safe folder.',
      category: 'file',
      requiresConfirmation: true,
      parameters: {
        type: 'object',
        properties: {
          src: { type: 'string' },
          dest: { type: 'string' },
        },
        required: ['src', 'dest'],
      },
    },
    async handler(args, ctx) {
      const src = normalize(String(args.src));
      const dest = normalize(String(args.dest));
      if (!inSafeFolder(dest, ctx.settings.safeFolder)) {
        const ok = await ctx.requestConfirmation('file_move', args, `Move ${src} → ${dest}`);
        if (!ok) return { ok: false, content: { skipped: true, reason: 'user_denied' } };
      }
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.rename(src, dest);
      return { ok: true, content: { moved: dest } };
    },
  },
  {
    schema: {
      name: 'file_copy',
      description: 'Copy a file to a destination (creates parent dirs).',
      category: 'file',
      parameters: {
        type: 'object',
        properties: { src: { type: 'string' }, dest: { type: 'string' } },
        required: ['src', 'dest'],
      },
    },
    async handler(args) {
      const src = normalize(String(args.src));
      const dest = normalize(String(args.dest));
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.copyFile(src, dest);
      return { ok: true, content: { copied: dest } };
    },
  },
  {
    schema: {
      name: 'file_delete',
      description: 'Delete a file or folder recursively. Always requires confirmation.',
      category: 'file',
      requiresConfirmation: true,
      parameters: {
        type: 'object',
        properties: { path: { type: 'string' } },
        required: ['path'],
      },
    },
    async handler(args, ctx) {
      const p = normalize(String(args.path));
      const stat = await fs.stat(p).catch(() => null);
      if (!stat) return { ok: false, content: { error: `Not found: ${p}` } };
      const ok = await ctx.requestConfirmation(
        'file_delete',
        args,
        `Delete ${stat.isDirectory() ? 'folder (recursive)' : 'file'}: ${p}`
      );
      if (!ok) return { ok: false, content: { skipped: true, reason: 'user_denied' } };
      await fs.rm(p, { recursive: true, force: true });
      return { ok: true, content: { deleted: p } };
    },
  },
];
