import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import type { RegisteredTool } from './registry';

const pexec = promisify(exec);

export const codeAgentControlTools: RegisteredTool[] = [
  {
    schema: {
      name: 'antigravity_send_prompt',
      description:
        'Send a prompt to Google Antigravity via its `agy` CLI. Choose the model that handles the coding task and the mode (planning/fast). Returns the run id and initial stdout.',
      category: 'code_agent',
      parameters: {
        type: 'object',
        properties: {
          prompt: { type: 'string' },
          model: { type: 'string', description: 'e.g. gemini-3.1-pro, claude-sonnet, gpt-oss.' },
          mode: { type: 'string', enum: ['planning', 'fast'] },
          project: { type: 'string' },
        },
        required: ['prompt'],
      },
    },
    async handler(args, ctx) {
      const cli = ctx.settings.antigravityCli || 'agy';
      const parts = [cli, 'run', `"${String(args.prompt).replace(/"/g, '\\"')}"`];
      if (args.model) parts.push('--model', String(args.model));
      if (args.mode) parts.push('--mode', String(args.mode));
      if (args.project) parts.push('--project', String(args.project));
      try {
        const { stdout, stderr } = await pexec(parts.join(' '), { maxBuffer: 4 * 1024 * 1024 });
        return { ok: true, content: { stdout: stdout.trim(), stderr: stderr.trim() } };
      } catch (err) {
        const e = err as { stdout?: string; stderr?: string; message?: string };
        return {
          ok: false,
          content: {
            error: e.message || 'agy CLI failed',
            stdout: e.stdout || '',
            stderr: e.stderr || '',
            hint: 'Confirm the Antigravity CLI is installed and on PATH (set path in Settings → antigravityCli).',
          },
        };
      }
    },
  },
  {
    schema: {
      name: 'antigravity_check_task',
      description: 'Check the status of a running Antigravity task by ID.',
      category: 'code_agent',
      parameters: {
        type: 'object',
        properties: { task_id: { type: 'string' } },
        required: ['task_id'],
      },
    },
    async handler(args, ctx) {
      const cli = ctx.settings.antigravityCli || 'agy';
      const { stdout } = await pexec(`${cli} status ${String(args.task_id)}`);
      return { ok: true, content: { status: stdout.trim() } };
    },
  },
  {
    schema: {
      name: 'antigravity_list_projects',
      description: 'List available Antigravity project workspaces.',
      category: 'code_agent',
      parameters: { type: 'object', properties: {}, required: [] },
    },
    async handler(_args, ctx) {
      const cli = ctx.settings.antigravityCli || 'agy';
      const { stdout } = await pexec(`${cli} projects list`);
      return { ok: true, content: { projects: stdout.trim() } };
    },
  },
];
