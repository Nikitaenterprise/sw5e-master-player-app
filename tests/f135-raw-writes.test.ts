// Test for F-135. A choice is written into the character's own file — safely, and so it
// can be taken back.
//
// The owner's check: after a choice, close and open the app — it is still there; the
// feed has a line with an undo button, and it really puts things back. So: the file gets the
// sw5e.com field and nothing else changes in it; the old file is kept next to it; the log
// gets the line first; a stale screen cannot overwrite a newer file; undo restores the
// file byte for byte; a power cut between the log line and the file is repaired on the
// next start, and a file replaced by hand is left alone; the server recomputes the card
// at once and keeps it across a restart; the demo writes into its own copy.
import { describe, it, expect, afterEach } from 'vitest';
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FromServer, RawEvent, SheetSummary } from '../packages/protocol/src/index.js';
import { parseRawChoice } from '../packages/protocol/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { Log } from '../apps/server/src/log.js';
import { choiceChanges, reconcileRaw, sha, undoRaw, writeRaw } from '../apps/server/src/rawWrites.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { readCharacter } from '../apps/server/src/sheetFiles.js';
import type { RawCharacter } from '../packages/schema/src/rawCharacter.js';
import { demoOptions, start, type Server } from '../apps/server/src/index.js';

const root = join(import.meta.dirname, '..');
const FROZEN = join(import.meta.dirname, 'fixtures', 'characters');
const compendium = loadCompendium({ root });
const GM = { kind: 'gm' as const, id: 'test' };

/** A throwaway copy of the frozen characters: tests write, the fixtures never change. */
function copy(): { dir: string; exports: string; events: string } {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f135-'));
  cpSync(FROZEN, join(dir, 'characters'), { recursive: true });
  return { dir, exports: join(dir, 'characters', 'source-exports'), events: join(dir, 'events') };
}
const readJson = (file: string): Record<string, unknown> => JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
const nigra = (exports: string): RawCharacter => {
  const read = readCharacter(exports, 'nigra-4');
  if (!read.ok) throw new Error(read.problem);
  return read.value;
};
const wisdomChoice = (exports: string): ReturnType<typeof choiceChanges> =>
  choiceChanges(nigra(exports), compendium, { kind: 'species-ability', ability: 'Wisdom' });

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

describe('F-135 запис вибору в сирий файл: безпечно й з відкатом', () => {
  it('вибір лягає в поле sw5e.com, решта файла та сама, стара копія поруч, рядок у журналі', () => {
    const { exports, events } = copy();
    const file = join(exports, 'nigra-4.json');
    const original = readFileSync(file, 'utf8');
    const planned = wisdomChoice(exports);
    if ('refused' in planned) throw new Error(planned.refused);
    const log = new Log(events, 1);
    const event = writeRaw(exports, log, 'nigra-4', planned.changes, planned.text, GM);
    if ('refused' in event) throw new Error(event.refused);

    const after = readJson(file);
    // Mon Calamari: +2 Charisma fixed, +1 Intelligence or Wisdom — the sheet keeps the whole.
    expect((after['species'] as Record<string, unknown>)['abilityScoreImprovement']).toEqual({ Charisma: 2, Wisdom: 1 });
    const before = JSON.parse(original) as Record<string, unknown>;
    (before['species'] as Record<string, unknown>)['abilityScoreImprovement'] = { Charisma: 2, Wisdom: 1 };
    expect(after, 'більше нічого у файлі не змінилось').toEqual(before);
    expect(readFileSync(file, 'utf8').includes('\n'), 'однорядковий експорт лишився однорядковим').toBe(original.includes('\n'));
    expect(readFileSync(`${file}.bak`, 'utf8'), 'попередній стан — поруч').toBe(original);
    const lines = log.read().raws;
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ type: 'character.raw', character: 'nigra-4', fileBefore: sha(original), fileAfter: sha(readFileSync(file, 'utf8')) });
    expect(planned.text).toBe('приріст виду Mon Calamari: +1 Мудрість');
  });

  it('числа перераховуються з файла: Мудрість Нигри +1, пробіл зник', () => {
    const { exports, events } = copy();
    const before = computeSummaries(root, exports)['nigra-4'] as SheetSummary;
    const planned = wisdomChoice(exports);
    if ('refused' in planned) throw new Error(planned.refused);
    writeRaw(exports, new Log(events, 1), 'nigra-4', planned.changes, planned.text, GM);
    const after = computeSummaries(root, exports)['nigra-4'] as SheetSummary;
    expect(after.choices?.some((g) => g.text.includes('Mon Calamari'))).toBe(false);
    expect(after.warnings.some((w) => w.includes('Mon Calamari'))).toBe(false);
    expect(before.choices?.find((g) => g.text.includes('Mon Calamari'))?.write).toEqual({ kind: 'species-ability', abilities: ['Intelligence', 'Wisdom'] });
  });

  it('застарілий екран не перезапише новіший файл; повторний вибір не пройде', () => {
    const { exports, events } = copy();
    const file = join(exports, 'nigra-4.json');
    const log = new Log(events, 1);
    const planned = wisdomChoice(exports);
    if ('refused' in planned) throw new Error(planned.refused);
    writeRaw(exports, log, 'nigra-4', planned.changes, planned.text, GM);
    const written = readFileSync(file, 'utf8');
    const stale = writeRaw(exports, log, 'nigra-4', planned.changes, planned.text, GM);
    expect(stale).toMatchObject({ refused: expect.stringContaining('файл персонажа змінився') });
    expect(readFileSync(file, 'utf8')).toBe(written);
    expect(log.read().raws, 'відмова в журнал не пишеться').toHaveLength(1);
    expect(wisdomChoice(exports)).toEqual({ refused: 'приріст виду вже вибрано' });
    expect(writeRaw(exports, log, '../evil', planned.changes, 'x', GM)).toEqual({ refused: 'такого персонажа немає' });
  });

  it('відкат повертає файл байт у байт — і двічі не відкочується', () => {
    const { exports, events } = copy();
    const file = join(exports, 'nigra-4.json');
    const original = readFileSync(file, 'utf8');
    const log = new Log(events, 1);
    const planned = wisdomChoice(exports);
    if ('refused' in planned) throw new Error(planned.refused);
    const event = writeRaw(exports, log, 'nigra-4', planned.changes, planned.text, GM) as RawEvent;
    const back = undoRaw(exports, log, [event], event.id, GM) as RawEvent;
    expect(back).toMatchObject({ undoes: event.id, text: `відкат: ${planned.text}` });
    expect(readFileSync(file, 'utf8')).toBe(original);
    expect(undoRaw(exports, log, [event, back], event.id, GM)).toEqual({ refused: 'цей вибір уже відкочено' });
    expect(undoRaw(exports, log, [event, back], back.id, GM)).toMatchObject({ refused: expect.stringContaining('це вже відкат') });
  });

  it('вимкнули світло між рядком журналу й файлом — при старті файл дописується', () => {
    const { exports, events } = copy();
    const file = join(exports, 'nigra-4.json');
    const original = readFileSync(file, 'utf8');
    const log = new Log(events, 1);
    const planned = wisdomChoice(exports);
    if ('refused' in planned) throw new Error(planned.refused);
    const event = writeRaw(exports, log, 'nigra-4', planned.changes, planned.text, GM) as RawEvent;
    const written = readFileSync(file, 'utf8');
    // The rename never happened: the log has the line, the file is the old one.
    writeFileSync(file, original);
    expect(reconcileRaw(exports, log.readAll().raws)).toEqual(['nigra-4: відновлено 1 запис, що не встигли лягти у файл']);
    expect(readFileSync(file, 'utf8')).toBe(written);
    expect(sha(written)).toBe(event.fileAfter);
    expect(reconcileRaw(exports, log.readAll().raws), 'другий старт — нічого робити').toEqual([]);
  });

  it('світло зникло посеред відкату — відкат теж дописується; файл, замінений руками, не чіпається', () => {
    const { exports, events } = copy();
    const file = join(exports, 'nigra-4.json');
    const original = readFileSync(file, 'utf8');
    const log = new Log(events, 1);
    const planned = wisdomChoice(exports);
    if ('refused' in planned) throw new Error(planned.refused);
    const event = writeRaw(exports, log, 'nigra-4', planned.changes, planned.text, GM) as RawEvent;
    const chosen = readFileSync(file, 'utf8');
    undoRaw(exports, log, [event], event.id, GM);
    writeFileSync(file, chosen);
    reconcileRaw(exports, log.readAll().raws);
    expect(readFileSync(file, 'utf8'), 'відкат доїхав').toBe(original);

    const fresh = `${original.slice(0, -1)}, "notes": "свіжий експорт"}`;
    writeFileSync(file, fresh);
    expect(reconcileRaw(exports, log.readAll().raws)).toEqual([]);
    expect(readFileSync(file, 'utf8'), 'рука власника перемагає повтор').toBe(fresh);
  });

  it('сервер: майстер вибирає — карточка перерахувалась, рядок із «відкотити», після перезапуску на місці', async () => {
    const { exports, events, dir } = copy();
    const options = { eventsDir: events, charactersDir: exports, repoDir: dir, stateDir: join(root, 'state'), shipsDir: join(import.meta.dirname, 'fixtures', 'ships') };
    server = await start(0, options);
    const { default: WebSocket } = await import('ws');
    const connect = async (role: 'gm' | 'player', character?: string): Promise<{ got: FromServer[]; send: (m: unknown) => void; close: () => void }> => {
      const socket = new WebSocket(`ws://127.0.0.1:${(server as Server).port}`);
      const got: FromServer[] = [];
      socket.on('message', (data) => got.push(JSON.parse(String(data)) as FromServer));
      await new Promise((r) => socket.on('open', r));
      socket.send(JSON.stringify({ type: 'hello', role, ...(character === undefined ? {} : { character }) }));
      await new Promise((r) => setTimeout(r, 300));
      return { got, send: (m) => socket.send(JSON.stringify(m)), close: () => socket.close() };
    };
    const player = await connect('player', 'nigra-4');
    player.send({ type: 'raw-choice', character: 'nigra-4', choice: { kind: 'species-ability', ability: 'Wisdom' } });
    await new Promise((r) => setTimeout(r, 300));
    expect(player.got.some((m) => m.type === 'refused' && m.reason.includes('записує майстер'))).toBe(true);
    expect(readJson(join(exports, 'nigra-4.json'))['species']).toMatchObject({ abilityScoreImprovement: {} });

    const gm = await connect('gm');
    const wisdomBefore = (gm.got.filter((m) => m.type === 'sheets').at(-1) as { sheets: Record<string, SheetSummary> }).sheets['nigra-4']?.abilityModifiers['Wisdom'];
    gm.send({ type: 'raw-choice', character: 'nigra-4', choice: { kind: 'species-ability', ability: 'Wisdom' } });
    await new Promise((r) => setTimeout(r, 400));
    const sheets = (gm.got.filter((m) => m.type === 'sheets').at(-1) as { sheets: Record<string, SheetSummary> }).sheets;
    expect(sheets['nigra-4']?.choices?.some((g) => g.text.includes('Mon Calamari')), 'пробіл зник без перезапуску').toBe(false);
    expect(sheets['nigra-4']?.abilityModifiers['Wisdom']).toBeGreaterThanOrEqual(wisdomBefore ?? 0);
    const notes = gm.got.filter((m) => m.type === 'raw-notes').at(-1) as { notes: { id: string; text: string }[] };
    expect(notes.notes.map((n) => n.text)).toEqual(['приріст виду Mon Calamari: +1 Мудрість']);
    gm.close();
    player.close();
    await server.close();

    // Close and open the app: the choice is in the file, so it is in the card.
    server = await start(0, options);
    const again = await connect('gm');
    const restarted = (again.got.filter((m) => m.type === 'sheets').at(-1) as { sheets: Record<string, SheetSummary> }).sheets;
    expect(restarted['nigra-4']?.choices?.some((g) => g.text.includes('Mon Calamari'))).toBe(false);
    const kept = again.got.find((m) => m.type === 'raw-notes') as { notes: { id: string }[] };
    expect(kept.notes, 'рядок у стрічці після перезапуску').toHaveLength(1);
    again.send({ type: 'raw-undo', event: kept.notes[0]?.id });
    await new Promise((r) => setTimeout(r, 400));
    expect(readJson(join(exports, 'nigra-4.json'))['species']).toMatchObject({ abilityScoreImprovement: {} });
    const undone = (again.got.filter((m) => m.type === 'sheets').at(-1) as { sheets: Record<string, SheetSummary> }).sheets;
    expect(undone['nigra-4']?.choices?.some((g) => g.text.includes('Mon Calamari')), 'відкат повернув пробіл').toBe(true);
    again.close();
  });

  it('демо пише у свою копію персонажів, не у файли власника', () => {
    // A scratch repository of its own: the demo folder is wiped on every call, and another
    // test file doing the same at the same moment must not pull the floor from under it (F-150).
    const repo = mkdtempSync(join(tmpdir(), 'holotable-f135-demo-'));
    const scratchState = join(repo, 'state');
    cpSync(FROZEN, join(scratchState, 'characters'), { recursive: true });
    const options = demoOptions(repo);
    expect(options.charactersDir).toBe(join(repo, '.cache', 'demo', 'characters', 'source-exports'));
    expect(existsSync(join(options.charactersDir as string, 'nigra-4.json'))).toBe(true);
    expect(existsSync(join(repo, '.cache', 'demo', 'characters', 'companions'))).toBe(true);
  });

  it('копії «як було» не їдуть у git разом зі state/', () => {
    const ignored = readFileSync(join(root, '.gitignore'), 'utf8');
    expect(ignored).toContain('state/characters/**/*.bak');
  });

  it('вибір, якого застосунок не вміє записати, відмовляється словами', () => {
    expect(parseRawChoice({ type: 'raw-choice', character: 'nigra-4', choice: { kind: 'species-ability', ability: 'Luck' } }))
      .toBe('такої характеристики немає');
    expect(parseRawChoice({ type: 'raw-choice', character: 'nigra-4', choice: { kind: 'rename' } }))
      .toBe('такого вибору застосунок ще не вміє записувати');
    const { exports } = copy();
    expect(choiceChanges(nigra(exports), compendium, { kind: 'species-ability', ability: 'Strength' }))
      .toEqual({ refused: 'вид «Mon Calamari» не дає вибору «Сила»' });
  });
});
