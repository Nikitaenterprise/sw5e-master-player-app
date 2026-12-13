// Test for F-166. The darkness buttons on the alignment scale actually work.
//
// The owner, after the game of 13.12.2026, reported that the darkness steps did nothing:
// the colour and the word Balanced stayed put. The log of that session has the trail — the
// score sat at Dark 5 for two and a half hours, then collapsed to 0 and never went below
// it again, however many times the dark steps were pressed. His own words are in the
// registry entry for F-166; comments here stay English, as the language rule says.
//
// The cause was one expression. `rebase` floored EVERY numeric field at zero, and
// alignment is the one field the books put on both sides of zero (F-115). Everything the
// table counts up — hit points lost, points spent, exhaustion — must keep that floor, so
// the range now belongs to the field rather than to the function.
//
// Why F-115 did not catch it: its live test sends intents with no `base`, and a change
// without a base skips rebase altogether. The real screen always sends one (`baseFor`),
// so the tests here send one too — that is the whole difference between green and the
// owner's table.
import { describe, it, expect, afterEach } from 'vitest';
import WebSocket from 'ws';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import {
  ALIGNMENT_LIMIT, alignmentWords, rangeOf, rebase, STATE_FIELDS,
  type CharacterState, type FromServer, type StateField,
} from '../packages/protocol/src/index.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { start, type Server } from '../apps/server/src/index.js';
import { Card } from '../apps/web/src/App.js';
import { baseFor } from '../apps/web/src/connection.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const summaries = computeSummaries(root, CHARACTERS);
const sheet = summaries['sandra-vong'] as NonNullable<(typeof summaries)[string]>;

let server: Server | null = null;
const cleanup: Array<() => void> = [];
afterEach(async () => {
  for (const c of cleanup.splice(0)) c();
  await server?.close();
  server = null;
});

const until = async (check: () => boolean, ms = 8000): Promise<void> => {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
  expect(check(), 'умова не настала вчасно').toBe(true);
};

async function screen(port: number, hello: object) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}`);
  const got: FromServer[] = [];
  socket.on('message', (b) => got.push(JSON.parse(b.toString('utf8')) as FromServer));
  await new Promise((r) => socket.on('open', r));
  socket.send(JSON.stringify({ type: 'hello', ...hello }));
  await until(() => got.some((m) => m.type === 'state'));
  cleanup.push(() => socket.terminate());
  return { send: (m: object) => socket.send(JSON.stringify(m)), got };
}

/**
 * One press of a step on the scale, the way the screen sends it: the value the screen
 * shows plus the step, with the state the screen saw as the base. The person presses; the
 * app only carries the press.
 */
function press(state: CharacterState, step: number): CharacterState {
  const score = typeof state.holotableAlignment === 'number' ? state.holotableAlignment : 0;
  const changes: CharacterState = { holotableAlignment: score + step };
  return rebase(state, baseFor(state, changes), changes);
}

describe('F-166 · кнопки темряви працюють', () => {
  it('межі знає поле, а не функція: у мінус ходить тільки схильність', () => {
    for (const field of STATE_FIELDS as readonly StateField[]) {
      const { min } = rangeOf(field);
      if (field === 'holotableAlignment') expect(min, 'схильність').toBe(-ALIGNMENT_LIMIT);
      else expect(min, `${field} не може бути відʼємним`).toBe(0);
    }
    expect(rangeOf('holotableAlignment').max, 'і зверху теж обмежена').toBe(ALIGNMENT_LIMIT);
    expect(rangeOf('hitPointsLost').max, 'решту зверху не обмежуємо').toBe(null);
  });

  it('пʼять разів «+5 темряви» підряд дають Dark 25, а не Balanced', () => {
    let state: CharacterState = { holotableAlignment: 0 };
    const trail: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      state = { ...state, ...press(state, -5) };
      trail.push(alignmentWords(state.holotableAlignment as number));
    }
    expect(trail).toEqual(['Dark 5', 'Dark 10', 'Dark 15', 'Dark 20', 'Dark 25']);
  });

  it('те саме з Dark 5 — саме на цьому все й ставало Balanced за столом', () => {
    // 13.12, 18:44 in the log: the score stood at Dark 5, and every dark step after that
    // resolved to zero.
    const state = press({ holotableAlignment: -5 }, -5);
    expect(alignmentWords(state.holotableAlignment as number)).toBe('Dark 10');
  });

  it('світло крізь нуль у темряву й назад', () => {
    let state: CharacterState = { holotableAlignment: 5 };
    state = { ...state, ...press(state, -5) };
    expect(alignmentWords(state.holotableAlignment as number), 'через нуль').toBe('Balanced');
    state = { ...state, ...press(state, -5) };
    expect(alignmentWords(state.holotableAlignment as number), 'і далі в темряву').toBe('Dark 5');
    state = { ...state, ...press(state, 1) };
    expect(alignmentWords(state.holotableAlignment as number), 'і назад до світла').toBe('Dark 4');
  });

  it('далі межі книги не йде — ні в темряву, ні в світло', () => {
    expect(press({ holotableAlignment: -ALIGNMENT_LIMIT }, -5).holotableAlignment).toBe(-ALIGNMENT_LIMIT);
    expect(press({ holotableAlignment: ALIGNMENT_LIMIT }, 5).holotableAlignment).toBe(ALIGNMENT_LIMIT);
  });

  it('полагодивши схильність, не зламали рахунок усього іншого', () => {
    expect(rebase({ hitPointsLost: 2 }, { hitPointsLost: 10 }, { hitPointsLost: 0 }), 'ХП не нижче нуля')
      .toEqual({ hitPointsLost: 0 });
    expect(rebase({ hitPointsLost: 22 }, { hitPointsLost: 15 }, { hitPointsLost: 10 }), 'різниця, а не абсолют')
      .toEqual({ hitPointsLost: 17 });
    expect(rebase({ exhaustion: 1 }, { exhaustion: 2 }, { exhaustion: 1 }), 'виснаження не нижче нуля')
      .toEqual({ exhaustion: 0 });
    expect(rebase({ forcePointsUsed: 0 }, { forcePointsUsed: 2 }, { forcePointsUsed: 1 }), 'поінти не нижче нуля')
      .toEqual({ forcePointsUsed: 0 });
  });

  it('за живим столом: майстер тисне темряву пʼять разів — і в стані Dark 25', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'holotable-f166-'));
    server = await start(0, { eventsDir: dir, charactersDir: CHARACTERS, repoDir: dir, stateDir: dir, sessionNumber: 1 });
    const master = await screen(server.port, { role: 'gm' });

    for (let i = 0; i < 5; i += 1) {
      const seen = server.state.one('sandra-vong') ?? {};
      const score = typeof seen.holotableAlignment === 'number' ? seen.holotableAlignment : 0;
      const changes = { holotableAlignment: score - 5 };
      master.send({ type: 'intent', character: 'sandra-vong', changes, base: baseFor(seen, changes), id: `f166-${String(i)}` });
      await until(() => server?.state.one('sandra-vong')?.holotableAlignment === score - 5);
    }
    expect(server.state.one('sandra-vong')?.holotableAlignment, 'пʼять кроків по пʼять у темряву').toBe(-25);
  });

  it('на карточці майстра видно бал, а не лише ярус', () => {
    // The book's first ten points are still the Balanced tier, so without the score itself
    // on screen a press really would look like nothing had happened. The card shows both.
    const html = renderToStaticMarkup(createElement(Card, {
      slug: 'sandra-vong', state: { holotableAlignment: -5 }, sheet, setAlignment: () => undefined,
    } as Parameters<typeof Card>[0]));
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text, 'бал').toContain('Dark 5');
    expect(text, 'і кнопки').toContain('+5 темряви');
  });
});
