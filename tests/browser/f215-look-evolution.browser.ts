// Test for F-215 in a real browser: the owner's check, pressed by a machine. Open the gallery
// on a phone-sized screen: it opens on generation 2, twenty children; every text in every one
// reads — the contrast as the browser really draws it, colours taken from the computed styles,
// gradients included — nothing spills out of its cell and no word is torn across two lines; a
// tick on a child survives a reload,
// the summary file carries its genes; the first sixty are one press away.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { start, type Server } from '../../apps/server/src/index.js';
import { LOOKS } from '../../apps/web/src/looks/variants/index.js';
import { GENERATION_2, GENERATION_SEED } from '../../apps/web/src/looks/evolve/generation.js';
import { browserPath, mustRun } from './stand.js';

const root = join(import.meta.dirname, '..', '..');
let browser: Browser;
let server: Server;
let dir: string;
let context: BrowserContext;
let page: Page;
const foreign: string[] = [];
const sockets: string[] = [];
const faults: string[] = [];

async function open(): Promise<void> {
  context = await browser.newContext({ viewport: { width: 400, height: 860 }, deviceScaleFactor: 2 });
  page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const origin = `http://127.0.0.1:${String(server.port)}`;
  page.on('request', (r) => { if (!r.url().startsWith(origin) && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) foreign.push(r.url()); });
  page.on('websocket', (ws) => sockets.push(ws.url()));
  page.on('pageerror', (e) => faults.push(String(e)));
  await page.goto(`${origin}/looks.html`);
  await page.locator('[data-look]').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
}

/**
 * Every text inside every bred look that does not read, and every block whose content spills
 * out. Runs in the page: the colours are the computed ones, so a CSS rule that loses the cascade
 * shows here even when the palette itself is right. A background with a gradient counts with all
 * its colours; a see-through one (glass) is judged over white and over black, the worst cases.
 * WCAG: 4.5:1, or 3:1 for large text.
 */
function unreadable(): Record<string, string[]> {
  const colors = (s: string): number[][] => [...s.matchAll(/rgba?\(([^)]+)\)/g)].map((m) => {
    const v = (m[1] ?? '').split(/[\s,/]+/).filter((x) => x !== '').map(Number);
    return [v[0] ?? 0, v[1] ?? 0, v[2] ?? 0, v[3] ?? 1];
  });
  const lum = (c: number[]): number => {
    const f = (x: number): number => { const s = x / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(c[0] ?? 0) + 0.7152 * f(c[1] ?? 0) + 0.0722 * f(c[2] ?? 0);
  };
  const ratio = (a: number[], b: number[]): number => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return ((x ?? 0) + 0.05) / ((y ?? 0) + 0.05); };
  const over = (c: number[], under: number[]): number[] => [0, 1, 2].map((i) => (c[i] ?? 0) * (c[3] ?? 1) + (under[i] ?? 0) * (1 - (c[3] ?? 1)));
  const out: Record<string, string[]> = {};
  for (const look of document.querySelectorAll('.ev')) {
    const id = look.closest('[data-look]')?.getAttribute('data-look') ?? '?';
    const bad: string[] = [];
    for (const el of look.querySelectorAll('*')) {
      const own = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '');
      if (!own || el.getClientRects().length === 0) continue;
      const cs = getComputedStyle(el);
      const fg = colors(cs.color)[0] ?? [0, 0, 0, 1];
      let node: Element | null = el;
      let under: number[][] | null = null;
      while (node !== null && look.contains(node)) {
        const s = getComputedStyle(node);
        const list = [...(s.backgroundImage === 'none' ? [] : colors(s.backgroundImage)), ...colors(s.backgroundColor).filter((c) => (c[3] ?? 1) > 0)];
        if (list.length > 0) { under = list; break; }
        node = node.parentElement;
      }
      if (under === null) continue;
      const flat = under.flatMap((c) => ((c[3] ?? 1) >= 1 ? [c] : [over(c, [255, 255, 255]), over(c, [0, 0, 0])]));
      const size = Number.parseFloat(cs.fontSize);
      const need = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700) ? 3 : 4.5;
      const worst = Math.min(...flat.map((b) => ratio(fg, b)));
      if (worst < need) bad.push(`«${(el.textContent ?? '').trim().slice(0, 16)}» ${worst.toFixed(2)} < ${String(need)}`);
    }
    for (const el of look.querySelectorAll('.ev-block, .ev-k, .ev-big')) {
      if (el.scrollWidth > el.clientWidth + 1) bad.push(`вилазить: ${el.className} ${String(el.scrollWidth)} > ${String(el.clientWidth)}`);
    }
    // A word torn in the middle reads as two — the speed label lost its last letter to the next
    // line. Breaking a word is how CSS hides the overflow above, so it is looked for on its own:
    // every word lies on one line.
    const walker = document.createTreeWalker(look, NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text !== null; text = walker.nextNode()) {
      const parent = text.parentElement;
      if (parent === null || parent.getClientRects().length === 0) continue;
      const vertical = getComputedStyle(parent).writingMode.startsWith('vertical');
      const words = /\S+/g;
      const body = text.textContent ?? '';
      for (let word = words.exec(body); word !== null; word = words.exec(body)) {
        const range = document.createRange();
        range.setStart(text, word.index);
        range.setEnd(text, word.index + word[0].length);
        const at = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0).map((r) => (vertical ? r.left : r.top)).sort((a, b) => a - b);
        const lines = at.filter((v, i) => i === 0 || v - (at[i - 1] ?? v) > 2).length;
        if (lines > 1) bad.push(`слово розірвано: «${word[0]}»`);
      }
    }
    if (bad.length > 0) out[id] = bad;
  }
  return out;
}

describe.skipIf(browserPath === null && !mustRun)('F-215 покоління 2 у справжньому браузері', () => {
  beforeAll(async () => {
    if (browserPath === null) throw new Error('Немає ні Chrome, ні Edge');
    if (!existsSync(join(root, 'apps', 'web', 'dist', 'looks.html'))) throw new Error('Клієнта не зібрано: спершу npm run build');
    browser = await chromium.launch({ executablePath: browserPath });
  });
  afterAll(() => browser?.close());
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'holotable-f215-'));
    cpSync(join(root, 'tests', 'fixtures', 'characters'), join(dir, 'characters'), { recursive: true });
    server = await start(0, {
      demo: true, eventsDir: join(dir, 'events'), charactersDir: join(dir, 'characters', 'source-exports'),
      stateDir: dir, repoDir: dir, storyDir: join(dir, 'story'), saveDir: join(dir, 'saved'),
    });
    foreign.length = 0;
    sockets.length = 0;
    faults.length = 0;
  });
  afterEach(async () => {
    await context?.close();
    await server.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    expect(faults, 'код сторінки падав').toEqual([]);
    expect(foreign, 'сторінка тягнула щось не з ноутбука').toEqual([]);
    expect(sockets, 'огляд відкрив сокет — а він не розмовляє з сервером').toEqual([]);
  });

  it('відкриваю огляд — покоління 2: двадцять нащадків, у кожному текст читається, нічого не вилазить і слова цілі', async () => {
    await open();
    expect(await page.locator('[data-look]').count(), 'на сторінці двадцять нащадків').toBe(GENERATION_2.length);
    expect(await page.getByRole('button', { name: `Покоління 2 · ${String(GENERATION_2.length)}` }).getAttribute('aria-pressed')).toBe('true');
    await expect.poll(() => page.locator('.gal-gen').textContent()).toContain('Мустафар');
    expect(await page.evaluate(unreadable), 'текст, що не читається, вміст, що вилазить, чи розірване слово').toEqual({});
    // The narrowest phone at the table: four cells across get tighter still.
    await page.setViewportSize({ width: 360, height: 860 });
    expect(await page.evaluate(unreadable), 'те саме на вузькому телефоні, 360 px').toEqual({});
    await page.setViewportSize({ width: 400, height: 860 });
    // Every backdrop shader compiles where there is a GPU; scrolled to, each says what it does.
    for (const look of GENERATION_2.filter((l) => l.shader)) await page.locator(`[data-look="${look.id}"] .gal-stage`).scrollIntoViewIfNeeded();
    const read = (): Promise<(string | null)[]> => page.locator('.lk-shader').evaluateAll((els) => els.map((e) => e.getAttribute('data-gl')));
    await expect.poll(async () => (await read()).filter((gl) => gl === null).length, { timeout: 10_000 }).toBe(0);
    expect((await read()).filter((gl) => gl === 'broken'), 'шейдер тла не скомпілювався').toEqual([]);
  });

  it('галочка на нащадку переживає перезавантаження, підсумок несе його гени; перший набір — одним натиском', async () => {
    await open();
    const [first] = GENERATION_2;
    if (first === undefined) throw new Error('порожнє покоління');
    const card = page.locator(`[data-look="${first.id}"]`);
    await card.getByRole('checkbox', { name: 'подобається' }).check();
    await card.getByRole('textbox').fill('середина — так');
    await page.reload();
    await card.waitFor();
    expect(await card.getByRole('checkbox', { name: 'подобається' }).isChecked(), 'галочка пережила перезавантаження').toBe(true);
    expect(await card.getByRole('textbox').inputValue()).toBe('середина — так');

    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Забрати підсумок' }).click()]);
    const saved = readFileSync(await file.path(), 'utf8');
    expect(saved).toContain(`Покоління 2 (насіння ${String(GENERATION_SEED)}): подобається 1 із ${String(GENERATION_2.length)}`);
    expect(saved).toContain(`✓ ${first.label} · ${first.name}`);
    expect(saved).toContain('середина — так');
    expect(saved).toContain(`гени: ${first.genes}`);

    await page.getByRole('button', { name: `Перший набір · ${String(LOOKS.length)}` }).click();
    expect(await page.locator('[data-look]').count(), 'перший набір — усі шістдесят').toBe(LOOKS.length);
    expect(new URL(page.url()).searchParams.get('set'), 'набір записано в адресі').toBe('first');
    await page.reload();
    await page.locator('[data-look]').first().waitFor();
    expect(await page.locator('[data-look]').count(), 'після перезавантаження — той самий набір').toBe(LOOKS.length);
  });
});
