// The stand for the tests that press buttons (F-199): the real server, the built page of
// the four-screen demo and a real browser — Chrome or Edge, whichever the computer has.
//
// Nothing is downloaded: playwright-core brings no browser of its own, and Edge is on every
// Windows (the same search as in F-127). The characters are the frozen ones from
// tests/fixtures, in a folder of their own: neither the owner's state/ nor his demo is touched.
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser, type FrameLocator, type Locator, type Page } from 'playwright-core';
import { start, type Server } from '../../apps/server/src/index.js';
import { findBrowser } from '../../tools/print-snapshots.js';

const root = join(import.meta.dirname, '..', '..');
const FIXTURES = join(root, 'tests', 'fixtures');
/** A picture of the four screens as they were when a test failed. */
export const PICTURES = join(root, '.cache', 'browser');

/** Where the browser is, or null. On GitHub there always is one, so there its absence is a fault. */
export const browserPath = findBrowser(process.platform, process.env, existsSync);
export const mustRun = process.env['CI'] !== undefined;

export interface Stand {
  page: Page;
  gm: FrameLocator;
  krinzh: FrameLocator;
  sandra: FrameLocator;
  nigra: FrameLocator;
  server: Server;
  /** What the page complained about: an exception in a screen's code. */
  faults: string[];
  close: () => Promise<void>;
}

export async function launch(): Promise<Browser> {
  if (browserPath === null) throw new Error('Немає ні Chrome, ні Edge — кнопок перевірити нема чим');
  if (!existsSync(join(root, 'apps', 'web', 'dist', 'demo.html'))) throw new Error('Клієнта не зібрано: спершу npm run build');
  return chromium.launch({ executablePath: browserPath });
}

/** The demo, all four screens connected. */
export async function openDemo(browser: Browser): Promise<Stand> {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f199-'));
  cpSync(join(FIXTURES, 'characters'), join(dir, 'characters'), { recursive: true });
  cpSync(join(FIXTURES, 'ships'), join(dir, 'ships'), { recursive: true });
  const server = await start(0, {
    demo: true, eventsDir: join(dir, 'events'), charactersDir: join(dir, 'characters', 'source-exports'),
    stateDir: dir, repoDir: dir, storyDir: join(dir, 'story'), saveDir: join(dir, 'saved'),
  });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1400 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const faults: string[] = [];
  page.on('pageerror', (error) => faults.push(String(error)));
  await page.goto(`http://127.0.0.1:${String(server.port)}/demo.html`);
  const screen = (label: string): FrameLocator => panel(page, label).frameLocator('iframe');
  const stand: Stand = {
    page, server, faults,
    gm: screen('Майстер'), krinzh: screen('Крінж-Дор'), sandra: screen('Сандра'), nigra: screen('Нигра'),
    close: async () => {
      await context.close();
      await server.close();
      rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    },
  };
  for (const who of [stand.gm, stand.krinzh, stand.sandra, stand.nigra]) await sees(who.getByText('підключено', { exact: true }));
  return stand;
}

/** One of the four panels, with its own buttons: "disconnect", "cut the wifi". */
export const panel = (page: Page, label: string): Locator => page.locator('.panel').filter({ hasText: label });

/** Wait until it is on the screen. What did not come is named by the error. */
export const sees = (what: Locator): Promise<void> => what.first().waitFor({ state: 'visible' });
export const gone = (what: Locator): Promise<void> => what.first().waitFor({ state: 'hidden' });

export async function photograph(stand: Stand, name: string): Promise<string> {
  mkdirSync(PICTURES, { recursive: true });
  const path = join(PICTURES, `${name}.png`);
  await stand.page.screenshot({ path });
  return path;
}
