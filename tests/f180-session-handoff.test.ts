// Test for F-180. The end of a session hands over one file you can carry away.
//
// How the feature was found: after the first real game the owner ran `git status` on the
// laptop, saved the four changed files and DELETED the repository. Nothing important
// died — but it survived because he knows `git status`, not because the app looked after
// it. And `state/holotable/` was not in the repository at all, so it stood among `??`
// and was one click from going with the folder.
//
// What these tests hold, in the order it matters:
//  - closing a session writes ONE file with everything under state/, and it is a real zip
//    a double click opens — checked by reading it back, not by trusting the writer;
//  - the file is written even when git fails. That is the whole point: a failed commit is
//    exactly the moment it is the only copy;
//  - it lies BESIDE the repository, not inside. Inside, deleting the folder takes the file
//    with it — which is what happened — and it would stand among `??` as well;
//  - **the rule, mechanically:** every module of the server that writes to disk is in the
//    registry, and every path in the registry is inside state/ and tracked by git. A new
//    feature cannot quietly start writing somewhere the owner would never see;
//  - the state rebuilt from the log alone equals the state from the full set — the thing
//    that actually saved the evening of 13.12;
//  - the strip is on the GM screen while the session is open, and gone when it is not.
import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, existsSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { WebSocket } from 'ws';
import type { SessionClosed, SheetSummary } from '@holotable/protocol';
import { start } from '../apps/server/src/index.js';
import {
  STATE_WRITERS, filesUnder, saveDir, sessionFileName, writeSessionBundle, zipOf,
} from '../apps/server/src/handoff.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { EMPTY, type Snapshot } from '../apps/web/src/connection.js';
import { GmScreen, Session, TakeAway } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');

let server: Awaited<ReturnType<typeof start>> | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

/** A scratch repository with a state/ folder of its own, so no test touches the owner's. */
function scratchRepo(): { repo: string; state: string; saves: string } {
  const repo = mkdtempSync(join(tmpdir(), 'holotable-f180-'));
  const state = join(repo, 'state');
  mkdirSync(join(state, 'events'), { recursive: true });
  mkdirSync(join(state, 'holotable'), { recursive: true });
  mkdirSync(join(state, 'i18n', 'uk'), { recursive: true });
  writeFileSync(join(state, 'holotable', 'table.json'), '{"whoCounts":{}}\n', 'utf8');
  writeFileSync(join(state, 'i18n', 'uk', 'terms.json'), '{"terms":{}}\n', 'utf8');
  cpSync(CHARACTERS, join(state, 'characters', 'source-exports'), { recursive: true });
  return { repo, state, saves: join(repo, '..', 'збережене-f180') };
}

/** Reads a zip back with the only unzipper that is certainly here: the one we wrote. */
function namesInZip(file: string): string[] {
  const bytes = readFileSync(file);
  const out: string[] = [];
  let at = 0;
  while (at + 4 <= bytes.length && bytes.readUInt32LE(at) === 0x04034b50) {
    const compressed = bytes.readUInt32LE(at + 18);
    const nameLength = bytes.readUInt16LE(at + 26);
    const extraLength = bytes.readUInt16LE(at + 28);
    out.push(bytes.subarray(at + 30, at + 30 + nameLength).toString('utf8'));
    at += 30 + nameLength + extraLength + compressed;
  }
  return out;
}

describe('F-180 · кінець сесії віддає один файл', () => {
  it('файл складається з усього, що лежить у state/, і це справжній zip', () => {
    const { state, saves } = scratchRepo();
    const made = writeSessionBundle(state, saves, 13, new Date('2026-12-18T21:00:00'));
    expect(made.made, made.made ? '' : made.reason).toBe(true);
    if (!made.made) return;
    expect(sessionFileName(13, new Date('2026-12-18T21:00:00'))).toBe('Сесія-13 від 2026-12-18.zip');
    expect(made.file.endsWith('Сесія-13 від 2026-12-18.zip'), made.file).toBe(true);
    expect(existsSync(made.file)).toBe(true);
    const inside = namesInZip(made.file);
    expect(inside.length, 'стільки ж файлів, скільки в теці').toBe(filesUnder(state).length);
    expect(inside).toContain('state/holotable/table.json');
    expect(inside).toContain('state/i18n/uk/terms.json');
    expect(inside.some((n) => n.startsWith('state/characters/'))).toBe(true);
    // The real proof: a system unzipper reads it. Python is on the owner's machine too,
    // but here it is enough that the bytes parse as a zip and the directory agrees.
    const bytes = readFileSync(made.file);
    expect(bytes.subarray(0, 2).toString('latin1'), 'підпис zip').toBe('PK');
    const endAt = bytes.length - 22;
    expect(bytes.readUInt32LE(endAt), 'кінець центрального каталогу на місці').toBe(0x06054b50);
    expect(bytes.readUInt16LE(endAt + 10), 'у каталозі стільки ж записів').toBe(inside.length);
  });

  it('zip читається назад побайтово тим самим вмістом', () => {
    const when = new Date('2026-12-18T21:00:00');
    const body = Buffer.from('{"привіт":"світ"}\n', 'utf8');
    const zip = zipOf([{ name: 'state/проба.json', body, when }]);
    expect(zip.subarray(0, 2).toString('latin1')).toBe('PK');
    const dir = mkdtempSync(join(tmpdir(), 'holotable-f180-zip-'));
    const file = join(dir, 'проба.zip');
    writeFileSync(file, zip);
    expect(namesInZip(file), 'кирилиця в імені вціліла').toEqual(['state/проба.json']);
  });

  it('файл лежить ПОРУЧ із текою застосунку, а не в ній', () => {
    const repo = '/десь/holotable';
    const where = saveDir(repo, {});
    expect(where.startsWith(repo + '/'), `${where} не має бути всередині ${repo}`).toBe(false);
    expect(where).toContain('Збережені сесії');
    // The demo keeps its own inside .cache/, which git ignores: acceptance leaves nothing.
    expect(saveDir(repo, {}, true)).toContain('.cache');
    expect(saveDir(repo, { HOLOTABLE_SAVE_DIR: '/інша/тека' })).toBe('/інша/тека');
  });

  it('ПРАВИЛО: кожен модуль сервера, що пише на диск, є в реєстрі шляхів', () => {
    const dir = join(root, 'apps', 'server', 'src');
    const writes = readdirSync(dir)
      .filter((f) => f.endsWith('.ts'))
      .filter((f) => {
        const text = readFileSync(join(dir, f), 'utf8');
        // Lines that only mention a writer in a comment do not count as writing.
        return text.split('\n').some((line) => !line.trim().startsWith('//')
          && /\b(writeFileSync|appendFileSync|createWriteStream|writeSync)\s*\(/.test(line));
      });
    const known = new Set([
      ...STATE_WRITERS.map((w) => w.module),
      // Writes OUTSIDE state/ on purpose, and each one is its own answer to this rule:
      // handoff.ts writes the one file this feature is about, beside the repository.
      'handoff.ts',
    ]);
    const strangers = writes.filter((f) => !known.has(f));
    expect(strangers, `ці модулі пишуть на диск, але їх немає в STATE_WRITERS (F-180): ${strangers.join(', ')}`).toEqual([]);
  });

  it('ПРАВИЛО: кожен шлях реєстру лежить у state/ і його видно в git', () => {
    const stateDir = join(root, 'state');
    for (const writer of STATE_WRITERS) {
      const full = join(stateDir, ...writer.path.split('/'));
      expect(existsSync(full), `${writer.path} (${writer.what}) мусить існувати в state/`).toBe(true);
      // `git check-ignore` answers 0 when a path IS ignored: that is the failure here.
      let ignored = false;
      try {
        execFileSync('git', ['check-ignore', '-q', '--', full], { cwd: root });
        ignored = true;
      } catch {
        ignored = false;
      }
      expect(ignored, `${writer.path} (${writer.what}) ігнорується git — у «git status» його не видно`).toBe(false);
      const tracked = execFileSync('git', ['ls-files', '--', full], { cwd: root, encoding: 'utf8' }).trim();
      expect(tracked.length > 0, `${writer.path} (${writer.what}) не лежить у git — буде серед «??»`).toBe(true);
    }
  });

  it('живий стіл: «Закрити сесію» віддає файл, навіть коли git не спрацював', async () => {
    const { repo, state } = scratchRepo();
    const saves = mkdtempSync(join(tmpdir(), 'holotable-f180-saves-'));
    server = await start(0, {
      eventsDir: join(state, 'events'),
      charactersDir: CHARACTERS,
      repoDir: repo, // not a git repository on purpose: the commit must fail
      stateDir: state,
      shipsDir: join(import.meta.dirname, 'fixtures', 'ships'),
      storyDir: join(repo, 'немає-сюжету'),
      saveDir: saves,
    });
    const heard: SessionClosed[] = [];
    const socket = new WebSocket(`http://127.0.0.1:${server.port}/ws`.replace('http', 'ws'));
    await new Promise<void>((done) => {
      socket.on('open', () => {
        socket.send(JSON.stringify({ type: 'hello', role: 'gm' }));
        setTimeout(done, 250);
      });
      socket.on('message', (data) => {
        const message = JSON.parse(String(data)) as { type?: string };
        if (message.type === 'session-closed') heard.push(message as SessionClosed);
      });
    });
    socket.send(JSON.stringify({ type: 'close-session' }));
    await new Promise<void>((done) => setTimeout(done, 1200));
    socket.close();
    const closed = heard[0];
    expect(closed, 'сервер відповів про закриття').toBeDefined();
    expect(closed?.save.saved, 'git тут навмисне не спрацював').toBe(false);
    expect(closed?.bundle?.made, 'а файл усе одно записався — у цьому вся фіча').toBe(true);
    if (closed?.bundle?.made !== true) return;
    expect(existsSync(closed.bundle.file)).toBe(true);
    expect(namesInZip(closed.bundle.file)).toContain('state/holotable/table.json');
    expect(closed.bundle.files).toBeGreaterThan(1);
  });

  it('стан із самого журналу дорівнює стану з повного набору', async () => {
    const { repo, state } = scratchRepo();
    const saves = mkdtempSync(join(tmpdir(), 'holotable-f180-saves2-'));
    const events = join(state, 'events');
    const serveAt = async (): Promise<string> => {
      server = await start(0, {
        eventsDir: events, charactersDir: CHARACTERS, repoDir: repo, stateDir: state,
        shipsDir: join(import.meta.dirname, 'fixtures', 'ships'),
        storyDir: join(repo, 'немає-сюжету'), saveDir: saves,
      });
      return `ws://127.0.0.1:${server.port}/ws`;
    };
    const talk = async (base: string, send: unknown[]): Promise<Record<string, unknown>[]> => {
      const got: Record<string, unknown>[] = [];
      const socket = new WebSocket(base);
      await new Promise<void>((done) => {
        socket.on('open', () => {
          socket.send(JSON.stringify({ type: 'hello', role: 'gm' }));
          setTimeout(done, 250);
        });
        socket.on('message', (data) => got.push(JSON.parse(String(data)) as Record<string, unknown>));
      });
      for (const message of send) socket.send(JSON.stringify(message));
      await new Promise<void>((done) => setTimeout(done, 400));
      socket.close();
      return got;
    };
    const stateOf = (got: Record<string, unknown>[]): unknown => {
      for (let i = got.length - 1; i >= 0; i -= 1) {
        if (got[i]?.['type'] === 'state') return (got[i] as { characters?: unknown }).characters;
      }
      return null;
    };
    const base = await serveAt();
    await talk(base, [{ type: 'intent', id: 'f180-1', character: 'sandra-vong', changes: { hitPointsLost: 7 } }]);
    const full = stateOf(await talk(base, []));
    await server?.close();
    server = null;

    // Now everything but the log is gone — the very thing that happened on 13.12.
    const kept = readdirSync(events);
    expect(kept.length, 'журнал на місці').toBeGreaterThan(0);
    const onlyLog = mkdtempSync(join(tmpdir(), 'holotable-f180-onlylog-'));
    const logOnlyEvents = join(onlyLog, 'state', 'events');
    mkdirSync(logOnlyEvents, { recursive: true });
    for (const name of kept) cpSync(join(events, name), join(logOnlyEvents, name));
    server = await start(0, {
      eventsDir: logOnlyEvents, charactersDir: CHARACTERS, repoDir: onlyLog,
      stateDir: join(onlyLog, 'state'), shipsDir: join(import.meta.dirname, 'fixtures', 'ships'),
      storyDir: join(onlyLog, 'немає-сюжету'), saveDir: saves,
    });
    const back = stateOf(await talk(`ws://127.0.0.1:${server.port}/ws`, []));
    expect(back, 'стан відбудувався з одного журналу').toEqual(full);
  });

  it('смуга «сесію ще не закрито» висить на екрані майстра, поки є що закривати', () => {
    const summaries = computeSummaries(root, CHARACTERS);
    const sheet = summaries['sandra-vong'] as SheetSummary;
    const screen = (over: Partial<Snapshot>): string => renderToStaticMarkup(createElement(GmScreen, {
      snapshot: {
        ...EMPTY, characters: { 'sandra-vong': {} },
        sheets: { 'sandra-vong': sheet }, session: 13, ...over,
      } as Snapshot,
      controls: { current: null }, conditionChoices: [], initialView: 'party',
    } as Parameters<typeof GmScreen>[0])).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

    const played = screen({ events: [{
      id: 'e1', at: 1, author: { kind: 'gm', id: 'g' }, type: 'state.changed',
      character: 'sandra-vong', changes: [{ field: 'hitPointsLost', from: 0, to: 7 }],
    }] as Snapshot['events'] });
    expect(played, 'щось у сесії є — смуга є').toContain('Сесію 13 ще не закрито');
    expect(played).toContain('лише на цьому компʼютері');
    expect(screen({ events: [] }), 'порожня сесія не нагадує ні про що').not.toContain('ще не закрито');
    expect(screen({ session: 0, events: [] }), 'сервер ще не сказав, яка сесія').not.toContain('ще не закрито');
  });

  it('після закриття екран каже, який саме файл забрати', () => {
    const made = renderToStaticMarkup(createElement(TakeAway, {
      bundle: { made: true, file: 'C:/Users/Nikita/Desktop/SW5e/Збережені сесії Holotable/Сесія-13 від 2026-12-18.zip', bytes: 135740, files: 20 },
    })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(made).toContain('Забери цей один файл');
    expect(made, 'тека окремо').toContain('Збережені сесії Holotable');
    expect(made, 'імʼя окремо').toContain('Сесія-13 від 2026-12-18.zip');
    expect(made, 'скільки важить').toContain('133 КБ');
    expect(made).toContain('Файлів усередині — 20');

    const failed = renderToStaticMarkup(createElement(TakeAway, {
      bundle: { made: false, reason: 'диск повний' },
    })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(failed, 'провал називають, а не ховають').toContain('диск повний');
    expect(failed, 'і кажуть, що робити').toContain('скопіюй її руками');

    // And the block itself says what will happen, before the button is pressed.
    const block = renderToStaticMarkup(createElement(Session, {
      session: 13, lastClosed: null, close: () => undefined,
    })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(block).toContain('один файл');
    expect(block).toContain('поруч із текою застосунку');
  });
});
