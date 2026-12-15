// Test for F-170. The handouts, split by the evening they went out on.
//
// The owner's note: "being able to save handouts by session. This is a general request
// that each session and what happened in it is not lost going into the next one".
//
// They were never lost: `handout.sent` is a line in a session log, and the server reads
// every log up to the current one, so they pile up. What was missing is the idea of a
// session in the screen itself — one flat list, growing without end, with no mark where
// one game stopped and the next began. And the log in the owner's folder is still
// `session-01.jsonl` after thirteen games, because the close button was never pressed.
//
// So what is held here: the number comes from the FILE a handout lies in and is never
// written into the line (the file already says it); two logs make two groups; closing a
// session opens the next log without breaking the reading of the old ones; and the
// button that closes it finally says what it will do and asks on the page itself.
import { describe, it, expect, afterEach } from 'vitest';
import WebSocket from 'ws';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { FromServer, Handout } from '../packages/protocol/src/index.js';
import { start, type Server } from '../apps/server/src/index.js';
import { Log } from '../apps/server/src/log.js';
import { Session } from '../apps/web/src/App.js';
import { HandoutDesk, Handouts, groupBySession, sessionLabel } from '../apps/web/src/Handouts.js';

const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const root = join(import.meta.dirname, '..');

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

/** A scratch folder of logs; no git, because closing without it must still work. */
function scratch(): { repo: string; stateDir: string; eventsDir: string } {
  const repo = mkdtempSync(join(tmpdir(), 'holotable-f170-'));
  const stateDir = join(repo, 'state');
  const eventsDir = join(stateDir, 'events');
  mkdirSync(eventsDir, { recursive: true });
  return { repo, stateDir, eventsDir };
}

async function serve(dirs: { repo: string; stateDir: string; eventsDir: string }): Promise<Server> {
  server = await start(0, {
    eventsDir: dirs.eventsDir, charactersDir: CHARACTERS, repoDir: dirs.repo, stateDir: dirs.stateDir,
  });
  return server;
}

interface Peer { messages: FromServer[]; send: (m: unknown) => void; close: () => void }

async function connectPeer(port: number, hello: Record<string, unknown>): Promise<Peer> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}`);
  const messages: FromServer[] = [];
  socket.on('message', (raw) => messages.push(JSON.parse(raw.toString('utf8')) as FromServer));
  await new Promise<void>((resolve, reject) => {
    socket.on('open', () => resolve());
    socket.on('error', reject);
  });
  socket.send(JSON.stringify({ type: 'hello', ...hello }));
  await new Promise((r) => setTimeout(r, 300));
  return { messages, send: (m) => socket.send(JSON.stringify(m)), close: () => socket.close() };
}

const until = async (check: () => boolean, ms = 10_000): Promise<void> => {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end) await new Promise((r) => setTimeout(r, 25));
  expect(check(), 'умова не настала вчасно').toBe(true);
};

/** The last list of handouts the server sent this screen. */
const handoutsOf = (peer: Peer): Handout[] => {
  const line = [...peer.messages].reverse().find((m) => m.type === 'handouts');
  return line === undefined ? [] : (line as { handouts: Handout[] }).handouts;
};

const handout = (over: Partial<Handout>): Handout => ({
  id: 'h', at: 0, author: { kind: 'gm', id: 'g' }, type: 'handout.sent', title: 'Роздаток', text: 'текст', to: [], ...over,
});

describe('F-170 · роздатки по сесіях', () => {
  it('живий стіл: роздатка несе номер сесії, і після закриття — наступний', async () => {
    const dirs = scratch();
    const s = await serve(dirs);
    const gm = await connectPeer(s.port, { role: 'gm' });
    gm.send({ type: 'handout-send', title: 'Д1', text: 'перший вечір', to: [] });
    await until(() => handoutsOf(gm).length === 1);
    expect(handoutsOf(gm)[0]?.session, 'перша сесія').toBe(1);

    gm.send({ type: 'close-session' });
    await until(() => s.sessionNumber === 2);
    gm.send({ type: 'handout-send', title: 'Д2', text: 'другий вечір', to: [] });
    await until(() => handoutsOf(gm).length === 2);
    const after = handoutsOf(gm);
    expect(after.map((h) => h.session), 'старий роздаток лишився в своїй сесії').toEqual([1, 2]);
    expect(after.map((h) => h.title)).toEqual(['Д1', 'Д2']);
    gm.close();

    // The number is NOT in the line on disk: the file it lies in is what says it.
    const first = readFileSync(join(dirs.eventsDir, 'session-01.jsonl'), 'utf8');
    expect(first).toContain('"title":"Д1"');
    expect(first, 'номер сесії в рядок журналу не пишеться').not.toContain('"session"');
    // And a fresh read of the folder gives the same two numbers back.
    const read = new Log(dirs.eventsDir).readAll().handouts
      .filter((h) => h.type === 'handout.sent');
    expect(read.map((h) => (h as Handout).session)).toEqual([1, 2]);
  });

  it('роздатки з двох журналів розкладені у дві групи, новіша зверху', () => {
    const groups = groupBySession([
      handout({ id: 'a', at: 1_000, session: 1, title: 'Д1' }),
      handout({ id: 'b', at: 2_000, session: 1, title: 'Д2' }),
      handout({ id: 'c', at: 9_000, session: 2, title: 'Д3' }),
    ]);
    expect(groups.map((g) => g.session)).toEqual([2, 1]);
    expect(groups[0]?.items.map((h) => h.title)).toEqual(['Д3']);
    // Inside a group the newest is first, as the GM's list has always shown them.
    expect(groups[1]?.items.map((h) => h.title)).toEqual(['Д2', 'Д1']);
    expect(groups[1]?.at, 'дата групи — коли вечір почався').toBe(1_000);
    expect(sessionLabel(groups[1] as { session: number; at: number; items: Handout[] })).toContain('Сесія 1');
    // A line written before the stamp existed still has a home of its own.
    expect(groupBySession([handout({ id: 'd', at: 1 })])[0]?.session).toBe(0);
    expect(sessionLabel({ session: 0, at: 1, items: [] })).toContain('Давні роздатки');
  });

  it('у майстра список розрізаний по вечорах, на телефоні — лише коли вечорів кілька', () => {
    const two = [
      handout({ id: 'a', at: 1_000, session: 1, title: 'Лист Гора' }),
      handout({ id: 'b', at: 9_000, session: 2, title: 'Журнал доступу' }),
    ];
    const desk = renderToStaticMarkup(createElement(HandoutDesk, {
      party: ['sandra-vong'], handouts: two, send: () => undefined, now: 10_000,
    }));
    expect([...desk.matchAll(/handout-group/g)].length, 'дві групи').toBe(2);
    expect(desk).toContain('Сесія 2');
    expect(desk).toContain('Сесія 1');
    expect(desk).toContain('роздатків 1');
    expect(desk.indexOf('Сесія 2'), 'новіший вечір зверху').toBeLessThan(desk.indexOf('Сесія 1'));

    const phoneTwo = renderToStaticMarkup(createElement(Handouts, { handouts: two }));
    expect(phoneTwo).toContain('Сесія 2');
    const phoneOne = renderToStaticMarkup(createElement(Handouts, { handouts: [two[0] as Handout] }));
    expect(phoneOne, 'один вечір — розділяти нічого').not.toContain('Сесія 1');
    expect(phoneOne).toContain('Лист Гора');
  });

  it('«Закрити сесію» каже, що буде, і питає на самій сторінці', () => {
    const html = renderToStaticMarkup(createElement(Session, {
      session: 13, lastClosed: null, close: () => undefined,
      handouts: [handout({ id: 'a', session: 13 }), handout({ id: 'b', session: 13 }), handout({ id: 'c', session: 12 })],
    }));
    expect(html, 'скільки роздатків у цьому вечорі').toContain('У цій сесії роздатків — 2');
    expect(html, 'що вже закрито').toContain('Раніше закриті: сесії 1–12');
    expect(html, 'що буде').toContain('відкриє сесію 14');
    expect(html).toContain('ХП, пули, умови й роздатки лишаються як є');
    // The question is asked on the page (F-100), not by the browser's own dialog.
    expect(html).toContain('confirm-start');
    expect(readFileSync(join(root, 'apps', 'web', 'src', 'App.tsx'), 'utf8'))
      .not.toContain('if (confirm(`Закрити сесію');
  });

  it('закриття не ламає читання старих журналів', async () => {
    const dirs = scratch();
    // Two evenings already played and written down before the server ever started.
    writeFileSync(join(dirs.eventsDir, 'session-01.jsonl'), `${JSON.stringify(
      handout({ id: 'veryold', at: 1, title: 'Дуже старий' }),
    )}\n`, 'utf8');
    writeFileSync(join(dirs.eventsDir, 'session-02.jsonl'), `${JSON.stringify(
      handout({ id: 'old', at: 2, title: 'Старий роздаток' }),
    )}\n`, 'utf8');
    const s = await serve(dirs);
    expect(s.sessionNumber, 'сервер став на останній журнал').toBe(2);
    const gm = await connectPeer(s.port, { role: 'gm' });
    expect(handoutsOf(gm).map((h) => h.session), 'обидва вечори прочитані').toEqual([1, 2]);
    gm.send({ type: 'close-session' });
    await until(() => s.sessionNumber === 3);
    gm.send({ type: 'handout-send', title: 'Новий', text: 'третій вечір', to: [] });
    await until(() => handoutsOf(gm).length === 3);
    expect(handoutsOf(gm).map((h) => h.session)).toEqual([1, 2, 3]);
    expect(groupBySession(handoutsOf(gm)).map((g) => g.session)).toEqual([3, 2, 1]);
    gm.close();
    // The old log is untouched: one line, exactly as it was written.
    expect(readFileSync(join(dirs.eventsDir, 'session-02.jsonl'), 'utf8').trim().split('\n').length).toBe(1);
  });
});
