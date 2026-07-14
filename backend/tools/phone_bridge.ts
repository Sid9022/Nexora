import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import fs from 'node:fs/promises';
import type { RegisteredTool } from './registry';

const pexec = promisify(exec);

async function adb(cmd: string): Promise<{ stdout: string; stderr: string }> {
  return pexec(`adb ${cmd}`, { maxBuffer: 20 * 1024 * 1024 });
}

export const phoneBridgeTools: RegisteredTool[] = [
  {
    schema: {
      name: 'phone_connect',
      description:
        'Connect to an Android phone over Wi-Fi ADB. Requires wireless debugging enabled on the phone. Example: ip=192.168.1.42, port=5555.',
      category: 'phone',
      parameters: {
        type: 'object',
        properties: {
          ip: { type: 'string' },
          port: { type: 'integer' },
        },
        required: ['ip'],
      },
    },
    async handler(args) {
      const port = Number(args.port || 5555);
      const { stdout } = await adb(`connect ${args.ip}:${port}`);
      const ok = /connected|already/i.test(stdout);
      return { ok, content: { message: stdout.trim() } };
    },
  },
  {
    schema: {
      name: 'phone_pull_latest_photo',
      description:
        'Pull the most recent photo/video from the phone camera roll (/sdcard/DCIM/Camera) to a local folder and return its local path.',
      category: 'phone',
      parameters: {
        type: 'object',
        properties: {
          dest_folder: { type: 'string', description: 'Local folder to save the photo. Defaults to Downloads/PhonePulls.' },
        },
        required: [],
      },
    },
    async handler(args) {
      const home = process.env.HOME || process.env.USERPROFILE || '.';
      const dest = String(args.dest_folder || path.join(home, 'Downloads', 'PhonePulls'));
      await fs.mkdir(dest, { recursive: true });
      // ls sorted by mtime, newest first
      const { stdout } = await adb(`shell "ls -1t /sdcard/DCIM/Camera 2>/dev/null | head -n 1"`);
      const name = stdout.trim();
      if (!name) return { ok: false, content: { error: 'No files found in /sdcard/DCIM/Camera' } };
      const local = path.join(dest, name);
      await adb(`pull /sdcard/DCIM/Camera/${name} "${local}"`);
      return { ok: true, content: { file: local } };
    },
  },
  {
    schema: {
      name: 'phone_push_file',
      description: 'Push a local file to a path on the phone. Requires confirmation.',
      category: 'phone',
      requiresConfirmation: true,
      parameters: {
        type: 'object',
        properties: { local_path: { type: 'string' }, phone_path: { type: 'string' } },
        required: ['local_path', 'phone_path'],
      },
    },
    async handler(args, ctx) {
      const ok = await ctx.requestConfirmation('phone_push_file', args, `Push ${args.local_path} → phone:${args.phone_path}`);
      if (!ok) return { ok: false, content: { skipped: true } };
      const { stdout } = await adb(`push "${args.local_path}" "${args.phone_path}"`);
      return { ok: true, content: { message: stdout.trim() } };
    },
  },
  {
    schema: {
      name: 'phone_list_devices',
      description: 'List devices currently connected via ADB.',
      category: 'phone',
      parameters: { type: 'object', properties: {}, required: [] },
    },
    async handler() {
      const { stdout } = await adb('devices');
      return { ok: true, content: { raw: stdout.trim() } };
    },
  },
];
