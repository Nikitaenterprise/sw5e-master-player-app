// Test for F-194. A spoiled file costs its own character, never the table.
//
// The owner's check: spoil one character's file, start — the application runs, the other
// four are in their places, and the GM's screen names the file and what is wrong in it.
// A saved promise (`JSON.parse(…) as RawCharacter`) is replaced by a check, so here every
// field of the real sheets is spoiled in turn: whatever the check lets through, the engine
// computes; the sheets as they are pass untouched.
import { describe, it, expect, afterEach } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FromServer } from '../packages/protocol/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { computeSheet } from '../packages/engine/src/index.js';
import { checkRawCompanion } from '../packages/engine/src/companion.js';
import { checkRawCharacter } from '../packages/schema/src/checkRawCharacter.js';
import type { RawCharacter } from '../packages/schema/src/rawCharacter.js';
import { readCharacter } from '../apps/server/src/sheetFiles.js';
import { start, type Server } from '../apps/server/src/index.js';
import { NotAtTheTable, SheetProblems } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const FROZEN = join(import.meta.dirname, 'fixtures', 'characters');
const compendium = loadCompendium({ root });
const sheetFiles = (dir: string): string[] => readdirSync(dir).filter((f) => f.endsWith('.json'));
const parse = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'));

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

function table(): { nigra: string; droid: string; run: () => Promise<number> } {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f194-'));
  cpSync(FROZEN, join(dir, 'characters'), { recursive: true });
  const charactersDir = join(dir, 'characters', 'source-exports');
  return {
    nigra: join(charactersDir, 'nigra-4.json'),
    droid: join(dir, 'characters', 'companions', 'nigra-4-droid.json'),
    run: async () => {
      await server?.close();
      server = await start(0, { eventsDir: join(dir, 'events'), charactersDir, repoDir: dir, stateDir: dir, sessionNumber: 1 });
      return server.port;
    },
  };
}

interface Screen { got: FromServer[]; send: (m: object) => void; last: <T extends FromServer['type']>(type: T) => Extract<FromServer, { type: T }> | undefined }
async function screen(port: number, hello: object): Promise<Screen> {
  const socket = new WebSocket(`ws://127.0.0.1:${String(port)}`);
  const got: FromServer[] = [];
  socket.on('message', (data) => got.push(JSON.parse(String(data)) as FromServer));
  await new Promise((resolve) => socket.once('open', resolve));
  socket.send(JSON.stringify({ type: 'hello', ...hello }));
  const last: Screen['last'] = (type) => got.filter((m): m is Extract<FromServer, { type: typeof type }> => m.type === type).at(-1);
  await expect.poll(() => last('sheets')).toBeDefined();
  return { got, last, send: (m) => socket.send(JSON.stringify(m)) };
}

describe('F-194 зіпсований лист не зупиняє гру', () => {
  // The files the party plays with are asked the same in F-133, the one test that reads them.
  it('справжні листи проходять без жодного зауваження', () => {
    const exports = join(FROZEN, 'source-exports');
    for (const file of sheetFiles(exports)) expect(checkRawCharacter(parse(join(exports, file))), file).toEqual([]);
    const companions = join(FROZEN, 'companions');
    for (const file of sheetFiles(companions)) expect(checkRawCompanion(parse(join(companions, file))), file).toEqual([]);
  });

  it('кожне поле справжніх листів псуємо по черзі: що перевірка пропустила — рушій рахує', () => {
    type Path = (string | number)[];
    const paths = (value: unknown, at: Path = []): Path[] => (typeof value === 'object' && value !== null
      ? [at, ...Object.entries(value).flatMap(([k, v]) => paths(v, [...at, Array.isArray(value) ? Number(k) : k]))]
      : [at]);
    const GONE = Symbol('gone');
    const fell: string[] = [];
    let tried = 0;
    const dir = join(FROZEN, 'source-exports');
    const seen = new Set<string>();
    for (const file of sheetFiles(dir)) {
      const good = readFileSync(join(dir, file), 'utf8');
      for (const path of paths(JSON.parse(good)).filter((p) => p.length > 0)) {
        const shape = path.map((k) => (typeof k === 'number' ? '[]' : k)).join('.');
        if (seen.has(shape)) continue;
        seen.add(shape);
        for (const bad of [GONE, null, 'x', 7, [], {}]) {
          const data = JSON.parse(good) as Record<string, unknown>;
          let at: Record<string | number, unknown> = data;
          for (const key of path.slice(0, -1)) at = at[key] as Record<string | number, unknown>;
          const last = path.at(-1) as string | number;
          if (bad === GONE && Array.isArray(at)) at.splice(Number(last), 1);
          else if (bad === GONE) delete at[last];
          else at[last] = bad;
          if (checkRawCharacter(data).length > 0) continue;
          tried += 1;
          try {
            computeSheet(data as unknown as RawCharacter, compendium);
          } catch (error) {
            fell.push(`${shape} = ${String(bad === GONE ? 'немає' : JSON.stringify(bad))}: ${(error as Error).message}`);
          }
        }
      }
    }
    expect(tried, 'перевірка не відкидає все підряд').toBeGreaterThan(500);
    expect(fell).toEqual([]);
  });

  it('зауваження називає файл, поле й біду; десять бід не стають стіною тексту', () => {
    const { nigra } = table();
    const dir = join(nigra, '..');
    const said = (text: string): string => {
      writeFileSync(nigra, text);
      const read = readCharacter(dir, 'nigra-4');
      return read.ok ? '' : read.problem;
    };
    const good = parse(nigra) as Record<string, unknown>;
    expect(said(JSON.stringify(good).replaceAll('"', '»'))).toBe('лист персонажа nigra-4.json зламаний: лапки перетворились на « » — файл скопіювали як текст, потрібен сам файл');
    expect(said('')).toContain('файл порожній');
    expect(said(JSON.stringify(good).slice(0, 300))).toContain('файл обривається');
    expect(said('{\n  "name" "Нигра"\n}')).toContain('помилка в рядку 2, знак 10');
    for (const spoiled of ['{', 'x', '[1,]', '{"a":1,}']) expect(said(spoiled), 'англійською не кажемо').not.toMatch(/[Ee]xpected|valid|property/);
    expect(said(JSON.stringify({ ...good, classes: [{ name: 'Operative', levels: '4' }] })))
      .toBe('лист персонажа nigra-4.json: «classes[0].levels» мусить бути цілим числом від 1 до 20');
    expect(said('{}')).toMatch(/немає «name»; немає «species»; немає «classes» \(і ще 5\)$/);
    expect(said('[]')).toBe('лист персонажа nigra-4.json: файл мусить бути обʼєктом JSON');
  });

  it('сервер стартує з чотирма, майстер читає, який файл зламаний, а телефону про це не кажуть', async () => {
    const t = table();
    writeFileSync(t.nigra, readFileSync(t.nigra, 'utf8').replaceAll('"', '»'));
    const port = await t.run();
    const gm = await screen(port, { role: 'gm' });
    expect(Object.keys(gm.last('sheets')?.sheets ?? {}).sort()).toEqual(['alister', 'anam-melekh', 'krinzh-dor', 'sandra-vong']);
    expect(Object.keys(gm.last('state')?.characters ?? {})).not.toContain('nigra-4');
    expect(gm.last('sheet-problems')?.problems).toEqual([expect.stringContaining('nigra-4.json')]);
    const phone = await screen(port, { role: 'player', character: 'alister' });
    expect(phone.last('sheet-problems')).toBeUndefined();
  });

  it('полагоджений файл повертає персонажа з усім, що з ним було: журнал нічого не забув', async () => {
    const t = table();
    const good = readFileSync(t.nigra, 'utf8');
    const first = await screen(await t.run(), { role: 'gm' });
    const before = first.last('state')?.characters['nigra-4']?.hitPointsLost ?? 0;
    first.send({ type: 'intent', character: 'nigra-4', changes: { hitPointsLost: Number(before) + 3 }, base: { hitPointsLost: before }, id: 'f194-hp' });
    await expect.poll(() => first.got.some((m) => m.type === 'event')).toBe(true);
    first.send({ type: 'combat-start' });
    await expect.poll(() => first.last('combat')?.combat).toBeTruthy();

    writeFileSync(t.nigra, '');
    const without = await screen(await t.run(), { role: 'gm' });
    expect(without.last('sheets')?.sheets['nigra-4'], 'бій у журналі, а листа немає — сервер живий').toBeUndefined();

    writeFileSync(t.nigra, good);
    const again = await screen(await t.run(), { role: 'gm' });
    expect(again.last('state')?.characters['nigra-4']?.hitPointsLost).toBe(Number(before) + 3);
    expect(again.last('sheet-problems')).toBeUndefined();
  });

  it('файл зіпсували посеред вечора: картка лишається останньою доброю, майстрові кажуть', async () => {
    const t = table();
    const gm = await screen(await t.run(), { role: 'gm' });
    const card = gm.last('sheets')?.sheets['nigra-4'];
    const good = readFileSync(t.nigra, 'utf8');
    const wear = (worn: Record<string, number>, base: unknown, id: string): void =>
      gm.send({ type: 'intent', character: 'nigra-4', changes: { holotableWorn: worn }, base: { holotableWorn: base }, id });
    writeFileSync(t.nigra, good.slice(0, 200));
    wear({ 'combat suit': 1 }, undefined, 'f194-a');
    await expect.poll(() => gm.last('sheet-problems')?.problems.length).toBe(1);
    expect(gm.last('sheets')?.sheets['nigra-4']?.maxHitPoints).toBe(card?.maxHitPoints);

    writeFileSync(t.nigra, good);
    wear({ 'combat suit': 0 }, { 'combat suit': 1 }, 'f194-b');
    await expect.poll(() => gm.last('sheet-problems')?.problems, { message: 'полагодили — рядок зникає' }).toEqual([]);
  });

  it('зіпсований лист дроїда забирає лише дроїда', async () => {
    const t = table();
    writeFileSync(t.droid, '{"name":"BOBR"}');
    const gm = await screen(await t.run(), { role: 'gm' });
    expect(Object.keys(gm.last('sheets')?.sheets ?? {})).toContain('nigra-4');
    expect(Object.keys(gm.last('companions')?.companions ?? {})).toEqual([]);
    expect(gm.last('sheet-problems')?.problems[0]).toContain('nigra-4-droid.json');
  });

  it('смуга майстра називає файл і каже, що робити; без бід її немає', () => {
    const strip = renderToStaticMarkup(createElement(SheetProblems, { problems: ['лист персонажа nigra-4.json: немає «classes»'] }));
    expect(strip).toContain('nigra-4.json: немає «classes»');
    expect(strip).toContain('перезапусти застосунок');
    expect(renderToStaticMarkup(createElement(SheetProblems, { problems: [] }))).toBe('');
    expect(renderToStaticMarkup(createElement(NotAtTheTable)), 'телефон такого персонажа не чекає вічно').toContain('Скажи майстрові');
  });
});
