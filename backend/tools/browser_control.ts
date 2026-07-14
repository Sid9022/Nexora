import path from 'node:path';
import fs from 'node:fs';
import { chromium, BrowserContext, Page } from 'playwright';
import type { RegisteredTool } from './registry';

// Single global registry of Playwright browser contexts and pages, keyed by
// `window_id`. This is what makes "open two side-by-side browsers" work as
// distinct addressable handles for the LLM.

interface WindowSlot {
  context: BrowserContext;
  page: Page;
}

const windows = new Map<string, WindowSlot>();

async function openContext(userDataDir: string, executablePath: string | undefined, viewport: { x: number; y: number; width: number; height: number }) {
  if (!fs.existsSync(userDataDir)) fs.mkdirSync(userDataDir, { recursive: true });
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    channel: executablePath ? undefined : 'chrome',
    executablePath: executablePath || undefined,
    viewport: null,
    args: [
      `--window-position=${viewport.x},${viewport.y}`,
      `--window-size=${viewport.width},${viewport.height}`,
    ],
  });
  return context;
}

export async function ensureWindow(
  id: string,
  opts: { userDataDir: string; executablePath?: string; position?: { x: number; y: number }; size?: { width: number; height: number } }
): Promise<WindowSlot> {
  const existing = windows.get(id);
  if (existing) return existing;
  const viewport = {
    x: opts.position?.x ?? 100,
    y: opts.position?.y ?? 100,
    width: opts.size?.width ?? 1000,
    height: opts.size?.height ?? 800,
  };
  const perWindowUserDataDir = path.join(opts.userDataDir, id);
  const context = await openContext(perWindowUserDataDir, opts.executablePath, viewport);
  const pages = context.pages();
  const page = pages[0] || (await context.newPage());
  const slot = { context, page };
  context.on('close', () => windows.delete(id));
  windows.set(id, slot);
  return slot;
}

export function openWindowsCount() {
  return windows.size;
}

export async function closeAllWindows() {
  for (const slot of windows.values()) {
    await slot.context.close().catch(() => undefined);
  }
  windows.clear();
}

export const browserControlTools: RegisteredTool[] = [
  {
    schema: {
      name: 'browser_open',
      description:
        'Open (or reuse) a Chromium browser window with a given ID and navigate to a URL. Multiple IDs = multiple side-by-side windows. If `use_real_chrome_profile` is true, the window uses your real signed-in Chrome profile so tabs like Cliq, FreJun, and Zoho Mail come up already logged in.',
      category: 'browser',
      parameters: {
        type: 'object',
        properties: {
          window_id: { type: 'string', description: 'Handle for later browser_* calls, e.g. "main" or "left".' },
          url: { type: 'string' },
          use_real_chrome_profile: { type: 'boolean', description: 'Reuse the user’s signed-in Chrome profile.' },
          x: { type: 'integer' },
          y: { type: 'integer' },
          width: { type: 'integer' },
          height: { type: 'integer' },
        },
        required: ['window_id', 'url'],
      },
    },
    async handler(args, ctx) {
      const id = String(args.window_id);
      const userDataDir = args.use_real_chrome_profile
        ? ctx.settings.chromeUserDataDir
        : path.join(ctx.userDataDir, 'chrome-agent-profile');
      const slot = await ensureWindow(id, {
        userDataDir,
        executablePath: ctx.settings.chromeExecutable || undefined,
        position: { x: Number(args.x ?? 60), y: Number(args.y ?? 60) },
        size: { width: Number(args.width ?? 1100), height: Number(args.height ?? 820) },
      });
      await slot.page.goto(String(args.url), { waitUntil: 'domcontentloaded' });
      return { ok: true, content: { window_id: id, url: slot.page.url() } };
    },
  },
  {
    schema: {
      name: 'browser_navigate',
      description: 'Navigate an already-open browser window to a URL, or activate a tab if it exists.',
      category: 'browser',
      parameters: {
        type: 'object',
        properties: {
          window_id: { type: 'string' },
          url: { type: 'string' },
          new_tab: { type: 'boolean' },
        },
        required: ['window_id', 'url'],
      },
    },
    async handler(args) {
      const slot = windows.get(String(args.window_id));
      if (!slot) return { ok: false, content: { error: `Window ${args.window_id} not open.` } };
      const target = String(args.url);
      if (args.new_tab) {
        const page = await slot.context.newPage();
        await page.goto(target, { waitUntil: 'domcontentloaded' });
        slot.page = page;
      } else {
        await slot.page.goto(target, { waitUntil: 'domcontentloaded' });
      }
      return { ok: true, content: { url: slot.page.url() } };
    },
  },
  {
    schema: {
      name: 'browser_click_selector',
      description: 'Click an element in a browser window by CSS selector. Prefer this over `browser_click_by_description` when a selector is known.',
      category: 'browser',
      parameters: {
        type: 'object',
        properties: {
          window_id: { type: 'string' },
          selector: { type: 'string' },
          timeout_ms: { type: 'integer' },
        },
        required: ['window_id', 'selector'],
      },
    },
    async handler(args) {
      const slot = windows.get(String(args.window_id));
      if (!slot) return { ok: false, content: { error: `Window ${args.window_id} not open.` } };
      await slot.page.click(String(args.selector), { timeout: Number(args.timeout_ms || 10_000) });
      return { ok: true, content: { clicked: String(args.selector) } };
    },
  },
  {
    schema: {
      name: 'browser_type_in_field',
      description: 'Type text into an input/textarea identified by CSS selector.',
      category: 'browser',
      parameters: {
        type: 'object',
        properties: {
          window_id: { type: 'string' },
          selector: { type: 'string' },
          text: { type: 'string' },
          submit: { type: 'boolean', description: 'Press Enter after typing.' },
        },
        required: ['window_id', 'selector', 'text'],
      },
    },
    async handler(args) {
      const slot = windows.get(String(args.window_id));
      if (!slot) return { ok: false, content: { error: `Window ${args.window_id} not open.` } };
      await slot.page.fill(String(args.selector), String(args.text));
      if (args.submit) await slot.page.press(String(args.selector), 'Enter');
      return { ok: true, content: { typed: (args.text as string).length + ' chars' } };
    },
  },
  {
    schema: {
      name: 'browser_get_page_text',
      description: 'Return the visible text of the current page (best-effort — heavy pages are truncated to 60KB).',
      category: 'browser',
      parameters: {
        type: 'object',
        properties: { window_id: { type: 'string' } },
        required: ['window_id'],
      },
    },
    async handler(args) {
      const slot = windows.get(String(args.window_id));
      if (!slot) return { ok: false, content: { error: `Window ${args.window_id} not open.` } };
      const text = await slot.page.evaluate(() => document.body?.innerText || '');
      return { ok: true, content: { url: slot.page.url(), text: text.slice(0, 60_000) } };
    },
  },
  {
    schema: {
      name: 'browser_screenshot',
      description: 'Screenshot the current page. Returns image inline (base64) — useful for vision-based clicks.',
      category: 'browser',
      parameters: {
        type: 'object',
        properties: {
          window_id: { type: 'string' },
          full_page: { type: 'boolean' },
        },
        required: ['window_id'],
      },
    },
    async handler(args) {
      const slot = windows.get(String(args.window_id));
      if (!slot) return { ok: false, content: { error: `Window ${args.window_id} not open.` } };
      const buf = await slot.page.screenshot({ fullPage: !!args.full_page, type: 'png' });
      const base64 = buf.toString('base64');
      return { ok: true, content: { url: slot.page.url(), width_bytes: buf.length }, imageBase64: base64 };
    },
  },
  {
    schema: {
      name: 'browser_click_by_description',
      description:
        "Vision-based click fallback. Screenshots the page and returns the image plus viewport size. The LLM should reply with (x, y) coordinates for the clicked element by calling `browser_click_at`. Use only when no CSS selector is available.",
      category: 'browser',
      parameters: {
        type: 'object',
        properties: {
          window_id: { type: 'string' },
          description: { type: 'string' },
        },
        required: ['window_id', 'description'],
      },
    },
    async handler(args) {
      const slot = windows.get(String(args.window_id));
      if (!slot) return { ok: false, content: { error: `Window ${args.window_id} not open.` } };
      const buf = await slot.page.screenshot({ type: 'png' });
      const size = slot.page.viewportSize() || { width: 1100, height: 820 };
      return {
        ok: true,
        content: {
          window_id: args.window_id,
          description: args.description,
          viewport: size,
          hint: 'Reply with `browser_click_at` giving (x, y) in viewport pixels for the element described.',
        },
        imageBase64: buf.toString('base64'),
      };
    },
  },
  {
    schema: {
      name: 'browser_click_at',
      description: 'Click at exact (x, y) pixel coordinates in the given browser window. Follow-up to browser_click_by_description.',
      category: 'browser',
      parameters: {
        type: 'object',
        properties: {
          window_id: { type: 'string' },
          x: { type: 'integer' },
          y: { type: 'integer' },
        },
        required: ['window_id', 'x', 'y'],
      },
    },
    async handler(args) {
      const slot = windows.get(String(args.window_id));
      if (!slot) return { ok: false, content: { error: `Window ${args.window_id} not open.` } };
      await slot.page.mouse.click(Number(args.x), Number(args.y));
      return { ok: true, content: { clicked_at: [Number(args.x), Number(args.y)] } };
    },
  },
  {
    schema: {
      name: 'browser_close',
      description: 'Close a browser window by ID.',
      category: 'browser',
      parameters: {
        type: 'object',
        properties: { window_id: { type: 'string' } },
        required: ['window_id'],
      },
    },
    async handler(args) {
      const slot = windows.get(String(args.window_id));
      if (!slot) return { ok: false, content: { error: `Window ${args.window_id} not open.` } };
      await slot.context.close();
      windows.delete(String(args.window_id));
      return { ok: true, content: { closed: args.window_id } };
    },
  },
];
