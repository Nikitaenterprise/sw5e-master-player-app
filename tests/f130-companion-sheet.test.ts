// Test for F-130. The companion's own A4 sheet: BOBR-1488, Nigra's droid.
//
// The owner's check: print the droid — the sheet looks like the people's sheets, and the
// numbers are the same as in Nigra's panel. So: the sheet is built from the same paper
// kit, its numbers come from the same companion engine as the panel, what the owner's
// own sheet sets against the book is marked ✎ (as hand edits are on a character), the
// state at the moment of printing is there, and the engine's warnings are not — since
// F-142 they belong on the GM's screen, not on paper.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { CompanionPrint, PrintData } from '../packages/protocol/src/index.js';
import { computeSummaries, computeCompanions, companionsForPrint, companionRules } from '../apps/server/src/sheets.js';
import { loadGlossary } from '../apps/server/src/glossary.js';
import { start, type Server } from '../apps/server/src/index.js';
import { CompanionSheet, printTargets } from '../apps/web/src/Print.js';
import { pagesFor } from '../tools/print-snapshots.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const COMPANIONS = join(import.meta.dirname, 'fixtures', 'characters', 'companions');
const sheets = computeSummaries(root, CHARACTERS);
const rules = companionRules(root);
const { terms } = loadGlossary(join(root, 'state'));
const printed = companionsForPrint(sheets, COMPANIONS, rules);
const droid = printed['nigra-4-droid'] as CompanionPrint;
const panel = computeCompanions(sheets, COMPANIONS)['nigra-4-droid'];

const html = (companion: CompanionPrint, state = {}): string => renderToStaticMarkup(createElement(CompanionSheet, {
  companion,
  state,
  glossary: terms,
  mode: 'both',
  session: 3,
  printedAt: new Date(2026, 11, 10),
}));
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

describe('F-130 лист компаньйона (дроїда) на A4', () => {
  it('числа на аркуші ті самі, що в панелі Нигри', () => {
    expect(droid, 'сервер віддає дроїда для паперу').toBeDefined();
    expect(panel).toBeDefined();
    expect(droid.maxHitPoints).toBe(panel?.maxHitPoints);
    expect(droid.armorClass).toBe(panel?.armorClass);
    expect(droid.initiative).toBe(panel?.initiative);
    expect(droid.attacks.map((a) => a.toHit)).toEqual(panel?.attacks.map((a) => a.toHit));
    const markup = html(droid);
    expect(markup, 'КБ 12 у шильді КБ').toMatch(new RegExp(`paper-ac-value.*?<span>${droid.armorClass}</span>`));
    expect(droid.armorClass).toBe(12);
    expect(markup, 'ініціатива +2').toMatch(/<span>\+2<\/span><\/div><div class="paper-banner wide quiet">Ініціатива/);
    expect(text(markup), 'Shockprod +4').toMatch(/Shockprod \+4/);
  });

  it('аркуш зібрано з того самого паперового набору, що й листи людей', () => {
    const sheet = html(droid);
    for (const cls of ['paper paper-sheet', 'paper-head', 'paper-group', 'paper-ability', 'paper-skill',
      'paper-pill', 'paper-ac', 'paper-vital', 'paper-ticks', 'paper-table', 'paper-feature', 'sheet-columns']) {
      expect(sheet.includes(cls), `на аркуші немає елемента набору ${cls}`).toBe(true);
    }
    expect(sheet.match(/paper-ability"/g), 'шість характеристик').toHaveLength(6);
    expect(sheet.match(/paper-sheet/g), 'дроїд — один аркуш').toHaveLength(1);
  });

  it('шапка каже, хто це й чий він', () => {
    const sheet = text(html(droid));
    expect(sheet).toContain('BOBR-1488');
    expect(sheet).toContain('Імʼя компаньйона');
    expect(sheet, 'господар — імʼям, не slug').toContain('Нигра 4 (Даг Меори)');
    expect(sheet).toContain('Дроїд-шукач (Tracker Droid)');
    expect(sheet, 'розмір і тип — двомовно').toContain('Крихітний (Tiny)');
  });

  it('навички стоять під своєю характеристикою, володіння позначене', () => {
    const sheet = html(droid);
    const dex = text(sheet.slice(sheet.indexOf('Спритність'), sheet.indexOf('Статура')));
    expect(dex, 'Скритність +4 з володінням — під Спритністю').toMatch(/● \+4 Скритність/);
    const int = text(sheet.slice(sheet.indexOf('Інтелект'), sheet.indexOf('Мудрість')));
    expect(int, 'Технології +5 з володінням — під Інтелектом').toMatch(/● \+5 Технології/);
    expect(int, 'Пілотування без володіння').toMatch(/○ \+3 Пілотування/);
  });

  it('риси, опори, мови й інструмент — словами', () => {
    const sheet = text(html(droid));
    for (const what of ['Camouflage Module', 'Ranged Interface Protocol', 'Medium Armor Master',
      'Splicer\'s Kit', 'Mon Cal', 'ion']) {
      expect(sheet, what).toContain(what);
    }
    expect(sheet, 'опір отрутній шкоді — перекладено глосарієм').toMatch(/Опір/);
  });

  it('те, що лист власника ставить усупереч книзі, позначене ✎, як ручна правка в людей', () => {
    const sheet = text(html(droid));
    expect(droid.fromSheet).toEqual({ level: true, maxHitPoints: true });
    expect(sheet, 'максимум ХП із листа').toContain('6✎');
    expect(sheet, 'рівень із листа').toContain('1✎');
    expect(sheet, 'підвал каже, що означає ✎').toContain('✎ з листа, не за книгою');
    const byBook = text(html({ ...droid, fromSheet: { level: false, maxHitPoints: false } }));
    expect(byBook).not.toContain('✎');
  });

  it('стан на момент друку: скільки ХП лишилось', () => {
    expect(text(html(droid, { hitPointsLost: 2 }))).toContain('на момент друку: 4');
    expect(text(html(droid))).toContain('на момент друку: 6');
  });

  it('попереджень рушія на папері немає — їхнє місце на екрані майстра (F-142)', () => {
    const sheet = text(html(droid));
    for (const warning of droid.warnings) expect(sheet).not.toContain(warning);
    expect(sheet).not.toContain('ще не враховуються');
  });

  it('два речення книги про бій із компаньйоном — дослівно', () => {
    const sheet = text(html(droid));
    expect(rules).toHaveLength(2);
    for (const rule of rules) expect(sheet).toContain(rule);
  });

  it('адреса вирішує, що друкувати', () => {
    const data = { sheets, companions: printed } as unknown as PrintData;
    expect(printTargets('?companion=nigra-4-droid', data)).toEqual({ characters: [], companions: ['nigra-4-droid'] });
    expect(printTargets('?character=alister', data)).toEqual({ characters: ['alister'], companions: [] });
    const all = printTargets('', data);
    expect(all.characters, '«Роздрукувати всіх» — пʼятеро').toHaveLength(5);
    expect(all.companions, '…і дроїд за ними').toEqual(['nigra-4-droid']);
    expect(printTargets('?companion=nobody', data)).toEqual({ characters: [], companions: [] });
  });

  it('знімки друку мають окремий файл дроїда', () => {
    const pages = pagesFor({ sheets, companions: printed });
    expect(pages.find((p) => p.url === '/?as=print&companion=nigra-4-droid')?.file).toBe('Компаньйон — BOBR-1488');
  });

  it('сервер віддає і дроїда, і його стан на момент друку', async () => {
    const eventsDir = mkdtempSync(join(tmpdir(), 'holotable-f130-'));
    server = await start(0, { eventsDir, charactersDir: CHARACTERS, repoDir: eventsDir, stateDir: join(root, 'state'), shipsDir: join(import.meta.dirname, 'fixtures', 'ships') });
    const data = (await (await fetch(`http://127.0.0.1:${server.port}/sheets.json`)).json()) as PrintData;
    expect(data.companions?.['nigra-4-droid']?.name).toBe('BOBR-1488');
    expect(data.companionStates?.['nigra-4-droid'], 'стан дроїда — окремо від партії').toBeDefined();
    expect(Object.keys(data.characters), 'у партії дроїда немає').not.toContain('nigra-4-droid');
  });

  it('дроїд без власника не ламає друк', () => {
    const dir = mkdtempSync(join(tmpdir(), 'holotable-f130-orphan-'));
    mkdirSync(dir, { recursive: true });
    const raw = JSON.parse(readFileSync(join(COMPANIONS, 'nigra-4-droid.json'), 'utf8')) as Record<string, unknown>;
    writeFileSync(join(dir, 'stray.json'), JSON.stringify({ ...raw, owner: 'nobody' }));
    expect(companionsForPrint(sheets, dir, rules)).toEqual({});
  });
});
