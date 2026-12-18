// Test for F-133. Tests stand on a frozen copy of the characters, not on the owner's live
// files.
//
// The owner's check: level someone up by hand — ПЕРЕВІРИТИ.bat stays green, and the golden
// test still checks its 193 numbers. So: the golden numbers and every engine test read
// tests/fixtures/characters (the five exports, the droid and the crew sheets as they were
// at 4th level); no test reaches into state/characters for numbers; the live files are
// checked only for being readable by the schema and the engine; and a character one level
// up still reads.
import { describe, it, expect } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { computeSummaries, computeCompanions } from '../apps/server/src/sheets.js';
import { readCharacter, readCompanion, readFolder } from '../apps/server/src/sheetFiles.js';
import { loadDeployments } from '../apps/server/src/deployments.js';
import { loadModifications } from '../apps/server/src/parts.js';

const root = join(import.meta.dirname, '..');
const FROZEN = join(import.meta.dirname, 'fixtures', 'characters');
const LIVE = join(root, 'state', 'characters');
const SLUGS = ['alister', 'anam-melekh', 'krinzh-dor', 'nigra-4', 'sandra-vong'];

interface Raw { name?: unknown; classes?: { name?: unknown; levels?: unknown }[] }
const read = (dir: string, slug: string): Raw => JSON.parse(readFileSync(join(dir, 'source-exports', `${slug}.json`), 'utf8')) as Raw;
const level = (raw: Raw): number => (raw.classes ?? []).reduce((sum, c) => sum + (typeof c.levels === 'number' ? c.levels : 0), 0);

describe('F-133 тести на замороженій копії персонажів', () => {
  it('заморожена копія: пʼятеро, дроїд і листи посад — усі на 4 рівні', () => {
    expect(readdirSync(join(FROZEN, 'source-exports')).filter((f) => f.endsWith('.json')).sort())
      .toEqual(SLUGS.map((s) => `${s}.json`));
    for (const slug of SLUGS) expect(level(read(FROZEN, slug)), slug).toBe(4);
    expect(readdirSync(join(FROZEN, 'companions'))).toContain('nigra-4-droid.json');
    expect(readdirSync(join(FROZEN, 'deployments')).sort()).toEqual(SLUGS.map((s) => `${s}.json`));
  });

  it('жоден тест не бере числа з живих файлів власника', () => {
    const offenders: string[] = [];
    for (const file of readdirSync(import.meta.dirname).filter((f) => f.endsWith('.test.ts') && f !== 'f133-frozen-characters.test.ts' && f !== 'f002-characters.test.ts')) {
      const text = readFileSync(join(import.meta.dirname, file), 'utf8');
      if (/'state', 'characters'|'state\/characters\/(source-exports|companions|deployments)|(STATE|stateDir), 'characters'|'state', 'ships'/.test(text)) offenders.push(file);
    }
    expect(offenders, 'ці тести читають state/characters чи state/ships — переведи їх на tests/fixtures/').toEqual([]);
  });

  it('живі файли читаються схемою й рушієм без помилок — числа з них не звіряються', () => {
    const files = readdirSync(join(LIVE, 'source-exports')).filter((f) => f.endsWith('.json'));
    expect(files.length, 'живі персонажі є').toBeGreaterThan(0);
    for (const file of files) {
      const raw = JSON.parse(readFileSync(join(LIVE, 'source-exports', file), 'utf8')) as Raw;
      expect(typeof raw.name, `${file}: імʼя`).toBe('string');
      expect(level(raw), `${file}: рівень від 1 до 20`).toBeGreaterThanOrEqual(1);
      expect(level(raw), `${file}: рівень від 1 до 20`).toBeLessThanOrEqual(20);
    }
    const sheets = computeSummaries(root, join(LIVE, 'source-exports'));
    expect(Object.keys(sheets).sort()).toEqual(files.map((f) => f.replace(/\.json$/, '')).sort());
    for (const sheet of Object.values(sheets)) {
      expect(sheet.maxHitPoints, `${sheet.name}: рушій порахував ХП`).toBeGreaterThan(0);
    }
    // A spoiled file no longer throws (F-194), so "does not throw" would prove nothing:
    // the owner's files must have nothing wrong in them.
    expect([...readFolder(join(LIVE, 'source-exports'), readCharacter).problems.values()]).toEqual([]);
    const companions = readFolder(join(LIVE, 'companions'), readCompanion);
    expect([...companions.problems.values()]).toEqual([]);
    expect(Object.keys(computeCompanions(sheets, join(LIVE, 'companions'))).sort()).toEqual([...companions.sheets.keys()].sort());
    expect(loadDeployments(join(LIVE, 'deployments'), Object.keys(sheets)).problems).toEqual([]);
    // The parts in weapons (F-088, F-152): every file there reads without a problem.
    for (const slug of Object.keys(sheets)) expect(loadModifications(join(LIVE, 'modifications'), slug).problem, slug).toBeNull();
  });

  it('підняття рівня в живому файлі нічого не ламає: персонаж читається, заморожена копія та сама', () => {
    const dir = mkdtempSync(join(tmpdir(), 'holotable-f133-'));
    cpSync(LIVE, dir, { recursive: true });
    const path = join(dir, 'source-exports', 'alister.json');
    const raw = JSON.parse(readFileSync(path, 'utf8')) as Raw & Record<string, unknown>;
    const classes = raw.classes as { levels: number }[];
    (classes[0] as { levels: number }).levels += 1;
    writeFileSync(path, JSON.stringify(raw));
    const sheets = computeSummaries(root, join(dir, 'source-exports'));
    expect(sheets['alister']?.details.level).toBe(level(raw));
    expect(sheets['alister']?.maxHitPoints).toBeGreaterThan(0);
    expect(level(read(FROZEN, 'alister')), 'заморожена копія не рухається').toBe(4);
  });
});
