// Print snapshots (F-127): the AI sees the sheet, not only the person.
//
// Printing broke the same way twice — screen styles leaked onto paper (F-030, F-031) —
// and both times a human found it, because this environment had no browser — which is
// the only reason the human step for looking at print exists. This tool renders every
// printed page through a real browser into real A4 PDFs, so the sheet can be looked at
// before anyone is asked to accept it.
//
//   node --import tsx tools/print-snapshots.ts [filter]
//
// The server runs in demo mode, so state/ is never touched; the numbers are the same,
// because demo works on a copy of the real characters.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export interface SnapshotPage {
  /** File name for the owner, without the extension. */
  file: string;
  /** Address on the server, with the leading slash. */
  url: string;
  /** One line saying what this page is, printed when the tool finishes. */
  what: string;
}

/** Everything the server can print, taken from its own data — never a hand-kept list. */
export function pagesFor(data: {
  sheets?: Record<string, { name?: string }>;
  ships?: Record<string, { summary?: { name?: string } }>;
  roles?: { deployment: string }[];
  companions?: Record<string, { name?: string }>;
}): SnapshotPage[] {
  const pages: SnapshotPage[] = [
    { file: 'Паперовий набір', url: '/?as=paper', what: 'вітрина елементів (F-126)' },
  ];
  const sheets = data.sheets ?? {};
  for (const slug of Object.keys(sheets).sort()) {
    const name = sheets[slug]?.name ?? slug;
    pages.push({ file: `Лист — ${name}`, url: `/?as=print&character=${encodeURIComponent(slug)}`, what: 'лист персонажа' });
  }
  if (Object.keys(sheets).length > 0) {
    pages.push({ file: 'Листи — усі', url: '/?as=print', what: 'усі листи персонажів одним файлом' });
  }
  for (const slug of Object.keys(data.companions ?? {}).sort()) {
    const name = data.companions?.[slug]?.name ?? slug;
    pages.push({ file: `Компаньйон — ${name}`, url: `/?as=print&companion=${encodeURIComponent(slug)}`, what: 'лист компаньйона' });
  }
  for (const slug of Object.keys(data.ships ?? {}).sort()) {
    const name = data.ships?.[slug]?.summary?.name ?? slug;
    pages.push({ file: `Корабель — ${name}`, url: `/?as=ship&what=sheet&ship=${encodeURIComponent(slug)}`, what: 'лист корабля' });
  }
  if ((data.roles ?? []).length > 0) {
    pages.push({ file: 'Розсадка екіпажу', url: '/?as=ship&what=cards', what: 'хто де сидить і аркуш кожної станції (F-132)' });
  }
  return pages;
}

/** Windows and macOS names are not legal with these in them; the owner reads the rest. */
export function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim();
}

/**
 * Where the browser is. Chrome first, then Edge — Edge is on every Windows, so the
 * owner never has to install anything. `HOLOTABLE_CHROME` wins over both.
 */
export function findBrowser(
  platform: string,
  env: Record<string, string | undefined>,
  exists: (path: string) => boolean,
): string | null {
  const wanted = env['HOLOTABLE_CHROME'];
  if (wanted !== undefined && wanted !== '') return exists(wanted) ? wanted : null;
  const programFiles = env['ProgramFiles'] ?? 'C:\\Program Files';
  const programFiles86 = env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
  const local = env['LOCALAPPDATA'] ?? '';
  const candidates: Record<string, string[]> = {
    win32: [
      `${programFiles}\\Google\\Chrome\\Application\\chrome.exe`,
      `${programFiles86}\\Google\\Chrome\\Application\\chrome.exe`,
      local === '' ? '' : `${local}\\Google\\Chrome\\Application\\chrome.exe`,
      `${programFiles}\\Microsoft\\Edge\\Application\\msedge.exe`,
      `${programFiles86}\\Microsoft\\Edge\\Application\\msedge.exe`,
    ],
    darwin: [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ],
    linux: ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium'],
  };
  for (const path of candidates[platform] ?? []) {
    if (path !== '' && exists(path)) return path;
  }
  return null;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** One page through the browser into one A4 PDF. */
async function renderPdf(browser: string, url: string, out: string, profile: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(browser, [
      '--headless',
      '--disable-gpu',
      '--no-sandbox',
      '--no-first-run',
      '--no-default-browser-check',
      `--user-data-dir=${profile}`,
      // The sheets fetch their numbers from the server, so the page needs time to draw.
      '--virtual-time-budget=10000',
      '--run-all-compositor-stages-before-draw',
      '--no-pdf-header-footer',
      `--print-to-pdf=${out}`,
      url,
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', (b: Buffer) => { err += String(b); });
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`браузер вийшов із кодом ${String(code)}\n${err}`))));
  });
}

async function main(): Promise<void> {
  const root = join(fileURLToPath(import.meta.url), '..', '..');
  const filter = process.argv[2] ?? '';
  const outDir = process.env['HOLOTABLE_SNAPSHOT_DIR'] ?? join(root, '.cache', 'друк-перегляд');
  const browser = findBrowser(process.platform, process.env, existsSync);
  if (browser === null) {
    console.error('\n  Не знайдено браузера, яким друкувати. Постав Google Chrome — або задай шлях\n'
      + '  до нього в змінній HOLOTABLE_CHROME. На Windows підійде і Microsoft Edge.\n');
    process.exit(1);
  }
  const port = Number(process.env['HOLOTABLE_PORT'] ?? 7795);
  const live = process.env['HOLOTABLE_SNAPSHOT_LIVE'] === '1';
  const server = spawn(process.execPath, ['--import', 'tsx', 'apps/server/src/run.ts'], {
    cwd: root,
    env: { ...process.env, HOLOTABLE_PORT: String(port), HOLOTABLE_OPEN: '', HOLOTABLE_DEMO: live ? '' : '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  server.stdout.on('data', (b: Buffer) => { log += String(b); });
  server.stderr.on('data', (b: Buffer) => { log += String(b); });
  try {
    for (let i = 0; i < 200 && !log.includes('Сервер працює'); i += 1) await sleep(100);
    if (!log.includes('Сервер працює')) throw new Error(`сервер не піднявся:\n${log}`);

    const data = await (await fetch(`http://localhost:${String(port)}/sheets.json`)).json() as Parameters<typeof pagesFor>[0];
    const pages = pagesFor(data).filter((p) => filter === '' || `${p.file} ${p.url}`.toLowerCase().includes(filter.toLowerCase()));
    if (pages.length === 0) throw new Error(`жодна сторінка не підійшла під «${filter}»`);
    mkdirSync(outDir, { recursive: true });
    const profile = join(root, '.cache', 'браузер-друку');
    rmSync(profile, { recursive: true, force: true });

    console.log(`\n  Друкую ${String(pages.length)} сторінок браузером:\n  ${browser}\n`);
    for (const page of pages) {
      const out = join(outDir, `${safeFileName(page.file)}.pdf`);
      await renderPdf(browser, `http://localhost:${String(port)}${page.url}`, out, profile);
      console.log(`  ✓ ${safeFileName(page.file)}.pdf — ${page.what}`);
    }
    rmSync(profile, { recursive: true, force: true });
    console.log(`\n  Готово. Файли лежать тут:\n  ${outDir}\n`);
    console.log(`  Усього файлів у теці: ${String(readdirSync(outDir).length)}\n`);
  } finally {
    server.kill();
  }
}

// Imported by the test for its pure parts; run only when started as a program.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
