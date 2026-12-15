// Test for F-183. A turn that left no trace is visible to the GM.
//
// From the log of the first real fight: eleven of its twelve turns left nothing at all.
// The app cannot know what a player did if they said it out loud, and it must not guess
// (ADR 0007) — but it did not SHOW the gap either. The next-turn button was pressed on
// and on, and at the end of thirty-eight minutes the log held one attack. Nothing to undo,
// nothing to read back, nothing to count the evening's spending from.
//
// So: the fight carries the trail of its turns, a turn with nothing in it says so, and
// the GM writes down what happened in his own words — which is a line of the log like
// any other, and can be taken back.
import { describe, it, expect, afterEach } from 'vitest';
import WebSocket from 'ws';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import {
  emptyTurn, parseCombatNote, turnKey,
  type CombatState, type Fighter, type FromServer,
} from '../packages/protocol/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { CombatTracker } from '../apps/server/src/combat.js';
import { Log } from '../apps/server/src/log.js';
import { start, type Server } from '../apps/server/src/index.js';
import { TurnTrail } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const compendium = loadCompendium({ root });
const summaries = computeSummaries(root, CHARACTERS);
const gm = { kind: 'gm', id: 'gm' } as const;

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

/** A fight with two of the party in it, rolled and under way. */
function fight(): { tracker: CombatTracker; state: () => CombatState } {
  const log = new Log(mkdtempSync(join(tmpdir(), 'holotable-f183-')), 1);
  const tracker = new CombatTracker(log, summaries, () => ({}), compendium);
  tracker.start(gm, ['sandra-vong', 'krinzh-dor']);
  tracker.roll(gm, 'sandra-vong', 18);
  tracker.roll(gm, 'krinzh-dor', 9);
  tracker.move(gm, 'next');
  return { tracker, state: () => tracker.view() as CombatState };
}

const fighterOf = (state: CombatState, slug: string): Fighter =>
  state.order.find((f) => f.character === slug) as Fighter;

describe('F-183 · хід, на якому нічого не записано, видно майстрові', () => {
  it('бій несе слід ходів: коли чий хід почався', () => {
    const { state } = fight();
    const trail = state().turns ?? [];
    expect(trail.length, 'перший хід уже почався').toBeGreaterThan(0);
    expect(trail[0]?.round).toBe(1);
    expect(trail[0]?.id).toBe(fighterOf(state(), 'sandra-vong').id);
    expect(typeof trail[0]?.at, 'час ходу — з журналу').toBe('number');
  });

  it('хід без жодного запису позначений, із записом — ні', () => {
    const { state } = fight();
    const now = state();
    const sandra = fighterOf(now, 'sandra-vong');
    expect(emptyTurn(now, sandra, 1, []), 'нічого не сталося — хід порожній').toBe(true);
    // Something of hers landed inside the turn: the turn is no longer empty.
    const at = (now.turns ?? [])[0]?.at ?? 0;
    expect(emptyTurn(now, sandra, 1, [{ at: at + 10, character: 'sandra-vong' }])).toBe(false);
    // Someone else's change in the same seconds is not hers.
    expect(emptyTurn(now, sandra, 1, [{ at: at + 10, character: 'krinzh-dor' }])).toBe(true);
    // A change from before the turn started is not hers either.
    expect(emptyTurn(now, sandra, 1, [{ at: at - 10, character: 'sandra-vong' }])).toBe(true);
    // A turn that never happened is not reported as empty.
    expect(emptyTurn(now, sandra, 7, [])).toBe(false);
  });

  it('дозапис заднім числом лягає рядком журналу, і його можна прибрати', () => {
    const { tracker, state } = fight();
    const sandra = fighterOf(state(), 'sandra-vong');
    const written = tracker.note(gm, sandra.id, 1, 'атакував');
    expect(typeof written, 'запис прийнято').not.toBe('string');
    expect(typeof written === 'object' && written.type).toBe('combat.noted');
    expect((state().noted ?? {})[turnKey(1, sandra.id)]).toBe('атакував');
    expect(emptyTurn(state(), sandra, 1, []), 'записаний хід уже не порожній').toBe(false);
    // Taken back by a line of its own; the log is only appended to (ADR 0002).
    tracker.note(gm, sandra.id, 1, '');
    expect((state().noted ?? {})[turnKey(1, sandra.id)]).toBeUndefined();
    expect(emptyTurn(state(), sandra, 1, [])).toBe(true);
    // A turn this fight never had is refused rather than invented.
    expect(typeof tracker.note(gm, sandra.id, 9, 'атакував')).toBe('string');
  });

  it('порожній хід не вигадує ні кидка, ні шкоди', () => {
    const { tracker, state } = fight();
    const sandra = fighterOf(state(), 'sandra-vong');
    const before = JSON.stringify(state().order);
    tracker.note(gm, sandra.id, 1, 'застосував силу');
    const after = state();
    expect(JSON.stringify(after.order), 'жодне число бійців не рушило').toBe(before);
    expect(after.lastAttack, 'атаки нізвідки не взялось').toBeUndefined();
    // The words are the GM's own, and only those three are offered.
    expect(parseCombatNote({ type: 'combat-note', turn: sandra.id, round: 1, what: 'атакував' }))
      .toEqual({ type: 'combat-note', turn: sandra.id, round: 1, what: 'атакував' });
    expect(typeof parseCombatNote({ type: 'combat-note', turn: '', round: 1, what: 'а' })).toBe('string');
    expect(typeof parseCombatNote({ type: 'combat-note', turn: 'x', round: 0, what: 'а' })).toBe('string');
    expect(typeof parseCombatNote({ type: 'combat-note', turn: 'x', round: 1, what: 'я'.repeat(81) })).toBe('string');
  });

  it('у черзі майстра це видно словами', () => {
    const { tracker, state } = fight();
    const sandra = fighterOf(state(), 'sandra-vong');
    const empty = renderToStaticMarkup(createElement(TurnTrail, {
      fighter: sandra, combat: state(), events: [], note: () => undefined,
    }));
    expect(empty).toContain('нічого не записано');
    expect(empty).toContain('атакував');
    expect(empty).toContain('нічого');

    tracker.note(gm, sandra.id, 1, 'застосував силу');
    const said = renderToStaticMarkup(createElement(TurnTrail, {
      fighter: sandra, combat: state(), events: [], note: () => undefined,
    }));
    expect(said).toContain('застосував силу');
    expect(said).toContain('прибрати');
    expect(said).not.toContain('нічого не записано');
  });

  it('живий стіл: записує майстер, гравцеві відмовлено', async () => {
    const events = mkdtempSync(join(tmpdir(), 'holotable-f183-live-'));
    server = await start(0, { eventsDir: events, charactersDir: CHARACTERS, repoDir: events, stateDir: join(root, 'state') });
    const open = async (hello: Record<string, unknown>): Promise<{ socket: WebSocket; heard: FromServer[] }> => {
      const socket = new WebSocket(`ws://127.0.0.1:${server?.port ?? 0}`);
      const heard: FromServer[] = [];
      socket.on('message', (raw) => heard.push(JSON.parse(raw.toString('utf8')) as FromServer));
      await new Promise<void>((done, fail) => { socket.on('open', () => done()); socket.on('error', fail); });
      socket.send(JSON.stringify({ type: 'hello', ...hello }));
      await new Promise((r) => setTimeout(r, 250));
      return { socket, heard };
    };
    const master = await open({ role: 'gm' });
    const player = await open({ role: 'player', character: 'sandra-vong' });
    master.socket.send(JSON.stringify({ type: 'combat-start' }));
    await new Promise((r) => setTimeout(r, 250));
    master.socket.send(JSON.stringify({ type: 'combat-roll', character: 'sandra-vong', roll: 15 }));
    await new Promise((r) => setTimeout(r, 250));
    master.socket.send(JSON.stringify({ type: 'combat-turn', direction: 'next' }));
    await new Promise((r) => setTimeout(r, 300));
    const combat = [...master.heard].reverse().find((m) => m.type === 'combat') as { combat: CombatState } | undefined;
    const turn = combat?.combat.turns?.[0];
    expect(turn, 'хід почався').toBeDefined();
    player.socket.send(JSON.stringify({ type: 'combat-note', turn: turn?.id ?? '', round: 1, what: 'атакував' }));
    await new Promise((r) => setTimeout(r, 250));
    expect(player.heard.some((m) => m.type === 'refused'), 'гравець ходи не записує').toBe(true);
    master.socket.send(JSON.stringify({ type: 'combat-note', turn: turn?.id ?? '', round: 1, what: 'атакував' }));
    await new Promise((r) => setTimeout(r, 300));
    const last = [...master.heard].reverse().find((m) => m.type === 'combat') as { combat: CombatState } | undefined;
    expect((last?.combat.noted ?? {})[turnKey(1, turn?.id ?? '')]).toBe('атакував');
    player.socket.close();
    master.socket.close();
  });
});
