import { spawn, exec } from 'node:child_process';
import { promisify } from 'node:util';
import type { RegisteredTool } from './registry';

const pexec = promisify(exec);

export const appControlTools: RegisteredTool[] = [
  {
    schema: {
      name: 'app_launch',
      description:
        'Launch a Windows app by name (e.g. "notepad", "chrome", "spotify") or an absolute .exe path. Uses PowerShell Start-Process so start-menu names resolve.',
      category: 'app',
      parameters: {
        type: 'object',
        properties: {
          name_or_path: { type: 'string', description: 'App name registered in start menu, or an absolute .exe path.' },
          args: { type: 'string', description: 'Optional space-separated CLI args.' },
        },
        required: ['name_or_path'],
      },
    },
    async handler(args) {
      const target = String(args.name_or_path);
      const extra = String(args.args || '');
      const psSafe = target.replace(/'/g, "''");
      const cmd = extra
        ? `powershell.exe -NoProfile -Command "Start-Process -FilePath '${psSafe}' -ArgumentList '${extra.replace(/'/g, "''")}'"`
        : `powershell.exe -NoProfile -Command "Start-Process -FilePath '${psSafe}'"`;
      await pexec(cmd);
      return { ok: true, content: { launched: target } };
    },
  },
  {
    schema: {
      name: 'app_close',
      description: 'Close a running app by process name (e.g. "notepad.exe"). Always requires confirmation.',
      category: 'app',
      requiresConfirmation: true,
      parameters: {
        type: 'object',
        properties: { process_name: { type: 'string' } },
        required: ['process_name'],
      },
    },
    async handler(args, ctx) {
      const name = String(args.process_name);
      const ok = await ctx.requestConfirmation('app_close', args, `Force-close process: ${name}`);
      if (!ok) return { ok: false, content: { skipped: true } };
      await pexec(`taskkill /IM "${name}" /F`);
      return { ok: true, content: { killed: name } };
    },
  },
  {
    schema: {
      name: 'app_list_running',
      description: 'List currently running top-level windows with their process names and titles.',
      category: 'app',
      parameters: { type: 'object', properties: {}, required: [] },
    },
    async handler() {
      // Use PowerShell to enumerate — Get-Process -IncludeUserName is admin-only, so we skip that.
      const { stdout } = await pexec(
        `powershell.exe -NoProfile -Command "Get-Process | Where-Object { $_.MainWindowTitle -ne '' } | Select-Object Id, ProcessName, MainWindowTitle | ConvertTo-Json -Compress"`
      );
      let list: unknown = [];
      try {
        list = JSON.parse(stdout);
      } catch {
        list = [];
      }
      if (!Array.isArray(list)) list = [list];
      return { ok: true, content: { processes: list } };
    },
  },
];

// Fire-and-forget spawn used elsewhere (kept exported for reuse)
export function spawnDetached(cmd: string, args: string[]) {
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore' });
  child.unref();
}
