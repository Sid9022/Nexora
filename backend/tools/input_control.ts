import type { RegisteredTool } from './registry';

// nut.js is loaded lazily so unit tests / non-Windows dev environments don't
// crash on import. The native binding for nut.js needs Windows + build tools.

async function loadNut() {
  return await import('@nut-tree-fork/nut-js');
}

export const inputControlTools: RegisteredTool[] = [
  {
    schema: {
      name: 'input_type_text',
      description: 'Type a string of text into the currently focused window using virtual keystrokes.',
      category: 'input',
      parameters: {
        type: 'object',
        properties: { text: { type: 'string' } },
        required: ['text'],
      },
    },
    async handler(args) {
      const { keyboard } = await loadNut();
      await keyboard.type(String(args.text));
      return { ok: true, content: { typed_chars: String(args.text).length } };
    },
  },
  {
    schema: {
      name: 'input_press_key',
      description: 'Press a keyboard key with optional modifiers. Key names use nut.js Key constants (e.g. "Enter", "Tab", "F5"). Modifiers: "Control", "Shift", "Alt", "LeftSuper".',
      category: 'input',
      parameters: {
        type: 'object',
        properties: {
          key: { type: 'string', description: 'Primary key, e.g. "Enter" or "A".' },
          modifiers: { type: 'array', description: 'Optional modifier keys.', items: { type: 'string' } },
        },
        required: ['key'],
      },
    },
    async handler(args) {
      const nut = await loadNut();
      const KeyMap = nut.Key as unknown as Record<string, number>;
      const primaryName = String(args.key);
      const primary = KeyMap[primaryName];
      if (primary === undefined) return { ok: false, content: { error: `Unknown key: ${primaryName}` } };
      const mods = (args.modifiers as string[] | undefined) || [];
      const modKeys = mods.map((m) => KeyMap[m]).filter((k) => k !== undefined) as number[];
      await nut.keyboard.pressKey(...modKeys, primary);
      await nut.keyboard.releaseKey(...modKeys, primary);
      return { ok: true, content: { pressed: [...mods, primaryName].join('+') } };
    },
  },
  {
    schema: {
      name: 'input_click',
      description: 'Move the mouse to (x, y) in screen pixels and left-click. Use `button="right"` for right-click.',
      category: 'input',
      parameters: {
        type: 'object',
        properties: {
          x: { type: 'integer' },
          y: { type: 'integer' },
          button: { type: 'string', enum: ['left', 'right', 'middle'] },
        },
        required: ['x', 'y'],
      },
    },
    async handler(args) {
      const { mouse, Point, Button } = await loadNut();
      await mouse.setPosition(new Point(Number(args.x), Number(args.y)));
      const btn = String(args.button || 'left');
      const map: Record<string, number> = { left: Button.LEFT, right: Button.RIGHT, middle: Button.MIDDLE };
      await mouse.click(map[btn] ?? Button.LEFT);
      return { ok: true, content: { clicked: [Number(args.x), Number(args.y)], button: btn } };
    },
  },
  {
    schema: {
      name: 'input_move_mouse',
      description: 'Move the mouse cursor to (x, y) without clicking.',
      category: 'input',
      parameters: {
        type: 'object',
        properties: { x: { type: 'integer' }, y: { type: 'integer' } },
        required: ['x', 'y'],
      },
    },
    async handler(args) {
      const { mouse, Point } = await loadNut();
      await mouse.setPosition(new Point(Number(args.x), Number(args.y)));
      return { ok: true, content: { moved: [Number(args.x), Number(args.y)] } };
    },
  },
  {
    schema: {
      name: 'input_focus_window',
      description: 'Bring the window whose title matches (case-insensitive substring) to the foreground.',
      category: 'input',
      parameters: {
        type: 'object',
        properties: { title_contains: { type: 'string' } },
        required: ['title_contains'],
      },
    },
    async handler(args) {
      const nut = await loadNut();
      const needle = String(args.title_contains).toLowerCase();
      const windows = await nut.getWindows();
      for (const w of windows) {
        const title = (await w.title).toLowerCase();
        if (title.includes(needle)) {
          await w.focus();
          return { ok: true, content: { focused: title } };
        }
      }
      return { ok: false, content: { error: `No window title contains "${needle}"` } };
    },
  },
];
