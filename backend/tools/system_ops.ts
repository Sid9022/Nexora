import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import fs from 'node:fs/promises';
import { clipboard } from 'electron';
import type { RegisteredTool } from './registry';

const pexec = promisify(exec);

export const systemOpsTools: RegisteredTool[] = [
  {
    schema: {
      name: 'system_get_clipboard',
      description: 'Read the current text contents of the OS clipboard.',
      category: 'system',
      parameters: { type: 'object', properties: {}, required: [] },
    },
    async handler() {
      return { ok: true, content: { text: clipboard.readText() } };
    },
  },
  {
    schema: {
      name: 'system_set_clipboard',
      description: 'Replace the OS clipboard with the given text.',
      category: 'system',
      parameters: {
        type: 'object',
        properties: { text: { type: 'string' } },
        required: ['text'],
      },
    },
    async handler(args) {
      clipboard.writeText(String(args.text));
      return { ok: true, content: { wrote_chars: String(args.text).length } };
    },
  },
  {
    schema: {
      name: 'system_take_screenshot',
      description: 'Take a screenshot of the primary display and save it as PNG. Returns the local file path.',
      category: 'system',
      parameters: {
        type: 'object',
        properties: { dest_folder: { type: 'string' } },
        required: [],
      },
    },
    async handler(args, ctx) {
      const dest = String(args.dest_folder || path.join(ctx.userDataDir, 'audio-tmp'));
      await fs.mkdir(dest, { recursive: true });
      const file = path.join(dest, `screenshot-${Date.now()}.png`);
      // Use PowerShell to grab the primary screen — avoids extra native deps.
      const ps = `Add-Type -AssemblyName System.Windows.Forms;
                  Add-Type -AssemblyName System.Drawing;
                  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds;
                  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height;
                  $g = [System.Drawing.Graphics]::FromImage($bmp);
                  $g.CopyFromScreen($b.X, $b.Y, 0, 0, $bmp.Size);
                  $bmp.Save('${file.replace(/\\/g, '\\\\')}', [System.Drawing.Imaging.ImageFormat]::Png);`;
      await pexec(`powershell.exe -NoProfile -Command "${ps.replace(/\n\s+/g, ' ')}"`);
      return { ok: true, content: { file } };
    },
  },
  {
    schema: {
      name: 'system_get_active_window',
      description: 'Return the title of the currently focused window.',
      category: 'system',
      parameters: { type: 'object', properties: {}, required: [] },
    },
    async handler() {
      const { stdout } = await pexec(
        `powershell.exe -NoProfile -Command "Add-Type '[DllImport(\\"user32.dll\\")]public static extern IntPtr GetForegroundWindow();[DllImport(\\"user32.dll\\")]public static extern int GetWindowText(IntPtr hWnd, System.Text.StringBuilder text, int count);' -Name Win32 -Namespace API; $sb = New-Object System.Text.StringBuilder 500; [API.Win32]::GetWindowText([API.Win32]::GetForegroundWindow(), $sb, 500) | Out-Null; $sb.ToString()"`
      );
      return { ok: true, content: { title: stdout.trim() } };
    },
  },
];
