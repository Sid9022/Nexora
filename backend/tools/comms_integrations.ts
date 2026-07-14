import type { RegisteredTool } from './registry';
import { ensureWindow } from './browser_control';

// Comms tools that drive the user's real, signed-in Chrome profile via Playwright.
// They read/inject content into the currently-loaded page — the LLM does the parsing.

async function openChromeWindow(id: string, url: string, ctx: import('./registry').ToolCtx) {
  const slot = await ensureWindow(id, {
    userDataDir: ctx.settings.chromeUserDataDir,
    executablePath: ctx.settings.chromeExecutable || undefined,
    position: { x: 40, y: 40 },
    size: { width: 1180, height: 860 },
  });
  if (!slot.page.url().startsWith(url.split('/').slice(0, 3).join('/'))) {
    await slot.page.goto(url, { waitUntil: 'domcontentloaded' });
  }
  return slot;
}

export const commsIntegrationsTools: RegisteredTool[] = [
  {
    schema: {
      name: 'cliq_find_recent_message',
      description:
        "Open Zoho Cliq (in the user's signed-in Chrome profile), search the DM thread for the named contact, and return the visible text of the most recent conversation. The LLM then extracts phone numbers, addresses, etc.",
      category: 'comms',
      parameters: {
        type: 'object',
        properties: { contact_name: { type: 'string' } },
        required: ['contact_name'],
      },
    },
    async handler(args, ctx) {
      const slot = await openChromeWindow('cliq', ctx.settings.cliqUrl, ctx);
      const name = String(args.contact_name);
      // Cliq's search field selector shifts across releases — try a few.
      const candidates = ['input[placeholder*="Search" i]', 'input[type="search"]', 'input[aria-label*="Search" i]'];
      let searchSelector: string | null = null;
      for (const sel of candidates) {
        if (await slot.page.locator(sel).count()) {
          searchSelector = sel;
          break;
        }
      }
      if (searchSelector) {
        await slot.page.fill(searchSelector, name);
        await slot.page.waitForTimeout(1200);
        // Click first result — heuristic
        const firstResult = slot.page.locator('[role="listitem"], [class*="searchResult"], [class*="user-list"]').first();
        if (await firstResult.count()) await firstResult.click();
        await slot.page.waitForTimeout(1000);
      }
      const text = await slot.page.evaluate(() => document.body?.innerText || '');
      return {
        ok: true,
        content: {
          contact_name: name,
          note: 'Full visible page text follows — parse the recent messages block for the phone number.',
          text: text.slice(0, 40_000),
        },
      };
    },
  },
  {
    schema: {
      name: 'frejun_click_to_call',
      description:
        'Place a phone call through FreJun via the browser. Types the number into the dial pad and clicks Call. Requires confirmation.',
      category: 'comms',
      requiresConfirmation: true,
      parameters: {
        type: 'object',
        properties: {
          phone_number: { type: 'string' },
          contact_label: { type: 'string' },
        },
        required: ['phone_number'],
      },
    },
    async handler(args, ctx) {
      const num = String(args.phone_number).replace(/\s+/g, '');
      const label = String(args.contact_label || 'unknown');
      const okConfirm = await ctx.requestConfirmation(
        'frejun_click_to_call',
        args,
        `Place a call via FreJun to ${label} (${num})?`
      );
      if (!okConfirm) return { ok: false, content: { skipped: true } };

      const slot = await openChromeWindow('frejun', ctx.settings.frejunDialUrl, ctx);
      // Try common selectors — FreJun's dial pad and call buttons.
      const dialSelectors = [
        'input[placeholder*="number" i]',
        'input[type="tel"]',
        'input[aria-label*="number" i]',
      ];
      let dialSel: string | null = null;
      for (const s of dialSelectors) {
        if (await slot.page.locator(s).count()) {
          dialSel = s;
          break;
        }
      }
      if (dialSel) {
        await slot.page.fill(dialSel, num);
      }
      const callBtnSelectors = [
        'button[aria-label*="call" i]',
        'button:has-text("Call")',
        '[data-testid*="call" i]',
      ];
      for (const s of callBtnSelectors) {
        const loc = slot.page.locator(s).first();
        if (await loc.count()) {
          await loc.click();
          return { ok: true, content: { called: num } };
        }
      }
      return {
        ok: false,
        content: {
          error: 'Could not locate a call button in FreJun — the UI may have changed.',
          hint: 'Fall back to `browser_click_by_description` on the frejun window to click the Call button visually.',
        },
      };
    },
  },
  {
    schema: {
      name: 'zoho_mail_compose_send',
      description:
        'Compose and send an email through Zoho Mail using the signed-in Chrome profile. Shows the draft first; only clicks Send after user confirmation.',
      category: 'comms',
      requiresConfirmation: true,
      parameters: {
        type: 'object',
        properties: {
          recipient_email: { type: 'string' },
          subject: { type: 'string' },
          body: { type: 'string' },
        },
        required: ['recipient_email', 'subject', 'body'],
      },
    },
    async handler(args, ctx) {
      const okConfirm = await ctx.requestConfirmation(
        'zoho_mail_compose_send',
        args,
        `Send email to ${args.recipient_email}\nSubject: ${args.subject}\n\n${String(args.body).slice(0, 400)}${String(args.body).length > 400 ? '…' : ''}`
      );
      if (!okConfirm) return { ok: false, content: { skipped: true } };

      const slot = await openChromeWindow('mail', ctx.settings.zohoMailUrl, ctx);
      // Try to open compose. Zoho Mail uses `?vT=c` for compose in some builds.
      const composeButtons = [
        'button:has-text("Compose")',
        'a:has-text("New Mail")',
        '[data-testid*="compose" i]',
      ];
      for (const s of composeButtons) {
        const loc = slot.page.locator(s).first();
        if (await loc.count()) {
          await loc.click();
          break;
        }
      }
      await slot.page.waitForTimeout(1200);

      // Fill To, Subject, Body — selectors vary, use best-effort chain
      const toSel = ['input[placeholder*="To" i]', 'input[aria-label*="To" i]'];
      const subjSel = ['input[placeholder*="Subject" i]', 'input[aria-label*="Subject" i]'];
      const bodySel = ['[contenteditable="true"]', 'div[role="textbox"]', 'textarea[aria-label*="body" i]'];
      const fillAny = async (sels: string[], text: string) => {
        for (const s of sels) {
          const loc = slot.page.locator(s).first();
          if (await loc.count()) {
            await loc.fill(text).catch(async () => {
              await loc.click();
              await slot.page.keyboard.type(text);
            });
            return true;
          }
        }
        return false;
      };
      await fillAny(toSel, String(args.recipient_email));
      await fillAny(subjSel, String(args.subject));
      await fillAny(bodySel, String(args.body));

      const sendSel = ['button:has-text("Send")', '[data-testid*="send" i]'];
      for (const s of sendSel) {
        const loc = slot.page.locator(s).first();
        if (await loc.count()) {
          await loc.click();
          return { ok: true, content: { sent_to: args.recipient_email } };
        }
      }
      return {
        ok: false,
        content: {
          error: 'Draft filled but Send button not found — check the compose window and click Send manually.',
        },
      };
    },
  },
];
