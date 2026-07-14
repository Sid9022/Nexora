import { fetch } from 'undici';
import type { RegisteredTool } from './registry';
import { ensureWindow } from './browser_control';

// Web search uses DuckDuckGo's HTML endpoint — no API key, no quota to hit.
// If that ever breaks, swap in Brave Search API (free tier) as a fallback.

async function ddgSearch(query: string, limit = 8) {
  const url = `https://duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: {
      'user-agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
    },
  });
  const html = await res.text();
  const results: { title: string; url: string; snippet: string }[] = [];
  // DuckDuckGo HTML results have a stable-ish structure — we extract by regex to
  // avoid pulling in cheerio for a single scrape.
  const rowRegex = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
  let m: RegExpExecArray | null;
  while ((m = rowRegex.exec(html)) && results.length < limit) {
    const rawUrl = m[1];
    // DuckDuckGo wraps in /l/?uddg=… — unwrap.
    let clean = rawUrl;
    const uddg = /uddg=([^&]+)/.exec(rawUrl);
    if (uddg) clean = decodeURIComponent(uddg[1]);
    results.push({
      title: stripHtml(m[2]).trim(),
      url: clean,
      snippet: stripHtml(m[3]).trim(),
    });
  }
  return results;
}

function stripHtml(s: string): string {
  return s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
}

export const webResearchTools: RegisteredTool[] = [
  {
    schema: {
      name: 'web_search',
      description: 'Search the web and return the top results with titles, URLs, and snippets. No API key needed.',
      category: 'web',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          limit: { type: 'integer' },
        },
        required: ['query'],
      },
    },
    async handler(args) {
      const limit = Math.max(1, Math.min(20, Number(args.limit || 8)));
      const results = await ddgSearch(String(args.query), limit);
      return { ok: true, content: { query: args.query, results } };
    },
  },
  {
    schema: {
      name: 'web_summarize_page',
      description:
        'Fetch a URL, extract the readable text (best-effort), and return the first ~40KB of body content. The LLM should then summarize from that text.',
      category: 'web',
      parameters: {
        type: 'object',
        properties: { url: { type: 'string' } },
        required: ['url'],
      },
    },
    async handler(args, ctx) {
      const url = String(args.url);
      // Prefer Playwright when the site is JS-heavy — we detect this by fetching
      // static HTML first and falling back to a browser render if it's tiny.
      const res = await fetch(url, {
        headers: {
          'user-agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
        },
      });
      const html = await res.text();
      let text = stripHtml(html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, ''));
      if (text.trim().length < 400) {
        const slot = await ensureWindow('__research', {
          userDataDir: ctx.userDataDir + '/chrome-agent-profile',
          executablePath: ctx.settings.chromeExecutable || undefined,
          position: { x: 60, y: 60 },
          size: { width: 1100, height: 820 },
        });
        await slot.page.goto(url, { waitUntil: 'domcontentloaded' });
        text = await slot.page.evaluate(() => document.body?.innerText || '');
      }
      return { ok: true, content: { url, text: text.slice(0, 40_000) } };
    },
  },
];
