// Test for F-189 in a real browser: the owner's check, pressed by a machine. Open the
// gallery on a phone-sized screen, tick, comment, reload, take the summary file; the
// shaders draw only while seen; nothing leaves the page — no request to another address,
// no socket, no byte in the event log.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { start, type Server } from '../../apps/server/src/index.js';
import { LOOKS } from '../../apps/web/src/looks/variants/index.js';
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

/** Every file under the folder with its size: the event log must not move. */
function sizes(folder: string): Record<string, number> {
  if (!existsSync(folder)) return {};
  const out: Record<string, number> = {};
  for (const name of readdirSync(folder, { recursive: true }) as string[]) {
    const full = join(folder, name);
    if (statSync(full).isFile()) out[name] = statSync(full).size;
  }
  return out;
}

async function open(options: { reducedMotion?: 'reduce' } = {}): Promise<void> {
  context = await browser.newContext({ viewport: { width: 400, height: 860 }, deviceScaleFactor: 3, ...options });
  page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const origin = `http://127.0.0.1:${String(server.port)}`;
  page.on('request', (r) => { if (!r.url().startsWith(origin) && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) foreign.push(r.url()); });
  page.on('websocket', (ws) => sockets.push(ws.url()));
  page.on('pageerror', (e) => faults.push(String(e)));
  await page.goto(`${origin}/looks.html`);
  await page.locator('[data-look]').first().waitFor();
}

/** The shader layer of a look: its mode and how many frames it has drawn. */
async function shader(id: string): Promise<{ mode: string | null; frames: number }> {
  const el = page.locator(`[data-look="${id}"] .lk-shader`).first();
  return { mode: await el.getAttribute('data-mode'), frames: Number((await el.getAttribute('data-frames')) ?? '0') };
}

describe.skipIf(browserPath === null && !mustRun)('F-189 огляд виглядів у справжньому браузері', () => {
  beforeAll(async () => {
    if (browserPath === null) throw new Error('Немає ні Chrome, ні Edge');
    if (!existsSync(join(root, 'apps', 'web', 'dist', 'looks.html'))) throw new Error('Клієнта не зібрано: спершу npm run build');
    // SwiftShader: WebGL in software where the machine has no GPU (GitHub's runner).
    browser = await chromium.launch({ executablePath: browserPath, args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  });
  afterAll(() => browser?.close());
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'holotable-f189-'));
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

  it('гортаю всі, ставлю галочку й коментар, перезавантажую — на місці; підсумок — файлом; журнал не змінився', async () => {
    const log = join(dir, 'events');
    const before = sizes(log);
    await open();
    expect(await page.locator('[data-look]').count(), 'на сторінці всі варіанти').toBe(LOOKS.length);
    const [first, last] = [LOOKS[0], LOOKS.at(-1)];
    if (first === undefined || last === undefined) throw new Error('порожній набір');

    // Scroll through every look: none may break the page while it draws.
    for (const look of LOOKS) await page.locator(`[data-look="${look.id}"] .gal-stage`).scrollIntoViewIfNeeded();

    const card = (id: string) => page.locator(`[data-look="${id}"]`);
    await card(first.id).getByRole('checkbox', { name: 'подобається' }).check();
    await card(first.id).getByRole('textbox').fill('стрілки — так, заклепок менше');
    await card(last.id).getByRole('textbox').fill('подумати');
    await page.reload();
    await card(first.id).waitFor();
    expect(await card(first.id).getByRole('checkbox', { name: 'подобається' }).isChecked(), 'галочка пережила перезавантаження').toBe(true);
    expect(await card(first.id).getByRole('textbox').inputValue()).toBe('стрілки — так, заклепок менше');
    expect(await card(last.id).getByRole('textbox').inputValue()).toBe('подумати');
    await page.getByRole('button', { name: 'подобаються 1' }).click();
    expect(await page.locator('[data-look]').count(), 'фільтр показує лише обрані').toBe(1);
    await page.getByRole('button', { name: `усі ${String(LOOKS.length)}` }).click();

    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Забрати підсумок' }).click()]);
    expect(file.suggestedFilename()).toMatch(/^вигляди-підсумок-\d{4}-\d\d-\d\d\.txt$/);
    const saved = readFileSync(await file.path(), 'utf8');
    expect(saved).toContain(`✓ 01 · ${first.name}`);
    expect(saved).toContain('стрілки — так, заклепок менше');
    expect(saved).toContain('З коментарем, але без галочки:');
    expect(saved).toContain(`Подобається: 1 із ${String(LOOKS.length)}`);

    expect(sizes(log), 'журнал подій не отримав жодного байта').toEqual(before);
  });

  it('шейдер малює, лише поки його видно; щільність обмежена; «GPU спить», коли жоден не на екрані', async () => {
    await open();
    const look = LOOKS.find((l) => l.shader);
    if (look === undefined) throw new Error('жодного шейдерного варіанта');
    const meter = page.getByRole('status');
    await page.locator(`[data-look="${look.id}"] .gal-stage`).scrollIntoViewIfNeeded();
    await expect.poll(async () => (await shader(look.id)).mode, { timeout: 10_000 }).toMatch(/^(loop|no-gl)$/);
    if ((await shader(look.id)).mode === 'loop') {
      const start = (await shader(look.id)).frames;
      await expect.poll(async () => (await shader(look.id)).frames, { timeout: 10_000 }).toBeGreaterThan(start + 5);
      await expect.poll(async () => meter.textContent(), { timeout: 5000 }).toContain('GPU працює');
      // A phone with three device pixels per CSS pixel: the canvas is capped at 1.5.
      const ratio = await page.locator(`[data-look="${look.id}"] .lk-canvas`).evaluate((c: HTMLCanvasElement) => c.width / c.clientWidth);
      expect(ratio, 'межа щільності пікселів').toBeLessThanOrEqual(1.5 + 0.01);
    }
    // Back to the top: the header and the index fill the screen, no shader is seen.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(async () => (await shader(look.id)).mode, { timeout: 10_000 }).toBe('off');
    expect(await page.locator(`[data-look="${look.id}"] .lk-canvas`).count(), 'поза екраном полотно й контекст GPU віддано').toBe(0);
    await expect.poll(async () => meter.textContent(), { timeout: 5000 }).toContain('GPU спить');
  });

  it('«менше руху» в системі — шейдер стоїть одним кадром', async () => {
    await open({ reducedMotion: 'reduce' });
    const look = LOOKS.find((l) => l.shader);
    if (look === undefined) throw new Error('жодного шейдерного варіанта');
    await page.locator(`[data-look="${look.id}"] .gal-stage`).scrollIntoViewIfNeeded();
    await expect.poll(async () => (await shader(look.id)).mode, { timeout: 10_000 }).toMatch(/^(still|no-gl)$/);
    const once = (await shader(look.id)).frames;
    // Thirty frames of the page go by — counted, not slept through — and the shader drew none.
    await page.evaluate(() => new Promise<void>((done) => {
      let n = 0;
      const step = (): void => { n += 1; if (n >= 30) done(); else requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }));
    expect((await shader(look.id)).frames, 'жодного кадру після першого').toBe(once);
    await expect.poll(async () => page.getByRole('status').textContent(), { timeout: 5000 }).toContain('Рух вимкнено');
  });
});
