// Test for F-127. The printed sheet can be looked at without a human.
//
// Printing broke the same way twice (F-030, F-031): screen styles reached the paper,
// and both times a person found it, because this environment had no browser. The tool
// renders every printed page through a real browser into A4 PDFs. What is guarded here
// is everything about it that can be guarded without a browser: the page list comes
// from the server's own data, the browser is found on every platform the owner uses,
// the launchers build before they print, and the files land outside the repository.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findBrowser, pagesFor, safeFileName } from '../tools/print-snapshots.js';

const root = join(import.meta.dirname, '..');
const read = (name: string): string => readFileSync(join(root, name), 'utf8');

describe('F-127 знімки друку', () => {
  it('список сторінок береться з даних сервера, а не з руки', () => {
    const pages = pagesFor({
      sheets: { 'sandra-vong': { name: 'Сандра Вонг' }, alister: { name: 'Алістер' } },
      ships: { 'mandrivna-zorya': { summary: { name: 'Мандрівна Зоря' } } },
      roles: [{ deployment: 'Gunner' }],
    });
    const files = pages.map((p) => p.file);
    expect(files).toContain('Лист — Алістер');
    expect(files).toContain('Лист — Сандра Вонг');
    expect(files).toContain('Корабель — Мандрівна Зоря');
    expect(files).toContain('Розсадка екіпажу');
    // Each page knows its own address, and the character ones carry the slug.
    const sandra = pages.find((p) => p.file === 'Лист — Сандра Вонг');
    expect(sandra?.url).toBe('/?as=print&character=sandra-vong');
    // Sorted, so the folder reads the same after every run.
    expect(files.indexOf('Лист — Алістер')).toBeLessThan(files.indexOf('Лист — Сандра Вонг'));
  });

  it('порожній сервер дає лише вітрину набору — нічого не вигадується', () => {
    const pages = pagesFor({});
    expect(pages).toHaveLength(1);
    expect(pages[0]?.url).toBe('/?as=paper');
  });

  it('імʼя файла не ламає Windows', () => {
    expect(safeFileName('Лист — Нигра 4 (Даг Меори)')).toBe('Лист — Нигра 4 (Даг Меори)');
    expect(safeFileName('Корабель: "Зоря"/носій')).toBe('Корабель- -Зоря--носій');
  });

  it('браузер знаходиться там, де він у власника', () => {
    const has = (paths: string[]) => (path: string): boolean => paths.includes(path);
    const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
    const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
    expect(findBrowser('win32', {}, has([chrome]))).toBe(chrome);
    // Edge is on every Windows, so nothing has to be installed.
    expect(findBrowser('win32', {}, has([edge]))).toBe(edge);
    // Chrome wins when both are there.
    expect(findBrowser('win32', {}, has([chrome, edge]))).toBe(chrome);
    expect(findBrowser('darwin', {}, has(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'])))
      .toContain('Google Chrome');
    expect(findBrowser('linux', {}, has(['/usr/bin/chromium']))).toBe('/usr/bin/chromium');
    expect(findBrowser('win32', {}, has([]))).toBeNull();
    // A path given by hand wins over everything — and a wrong one is not quietly ignored.
    expect(findBrowser('linux', { HOLOTABLE_CHROME: '/opt/chrome' }, has(['/opt/chrome', '/usr/bin/chromium']))).toBe('/opt/chrome');
    expect(findBrowser('linux', { HOLOTABLE_CHROME: '/opt/chrome' }, has(['/usr/bin/chromium']))).toBeNull();
  });

  it('знімки не торкаються стану власника й не потрапляють у git', () => {
    const tool = read('tools/print-snapshots.ts');
    // Demo mode: state/ is never written while snapshots are taken.
    expect(tool).toContain("HOLOTABLE_DEMO: live ? '' : '1'");
    expect(tool).toContain("'.cache'");
    expect(read('.gitignore')).toContain('.cache/');
  });

  it('обидва запускачі є, перевіряють Node і збирають перед друком', () => {
    for (const launcher of ['ЗНІМКИ-ДРУКУ.bat', 'ЗНІМКИ-ДРУКУ.command']) {
      expect(existsSync(join(root, launcher)), `немає ${launcher}`).toBe(true);
      const text = read(launcher);
      const checkNode = Math.max(text.indexOf('node tools\\check-node.mjs'), text.indexOf('node tools/check-node.mjs'));
      expect(checkNode, `${launcher} не перевіряє версію Node`).toBeGreaterThan(-1);
      const build = text.indexOf('npm run build');
      const print = text.indexOf('print-snapshots.ts');
      expect(checkNode).toBeLessThan(build);
      // A broken build must not print yesterday's page as if it were today's.
      expect(build, `${launcher} друкує, не зібравши`).toBeLessThan(print);
    }
  });

  it('крок людини Л-10 більше не про те, що АІ сліпий', () => {
    const human = read('docs/ЩО-МУСИТЬ-ЛЮДИНА.md');
    const step = human.slice(human.indexOf('## Л-10'), human.indexOf('## Л-11') === -1 ? undefined : human.indexOf('## Л-11'));
    expect(step).toContain('F-127');
    expect(step).toContain('принтер');
  });
});
