// Test for F-218. Whoever has had a turn this round does not get a second one.
//
// The order of a fight follows the sheets at once (F-209), and the owner wants it so: "an
// instant change, but no double turn in a round" (23.12.2026). The turn goes by place in the
// order, so someone who had acted and then moved below the current turn — a stimulant taken
// off, an effect over — was reached by "next" a second time in the same round. Who has acted is
// read from the trail of turns the log already keeps (F-183); nothing new is stored.
import { afterEach, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { actedThisRound, nextTurn, nextTurnRound, type CombatState, type Fighter, type FromServer } from '../packages/protocol/src/index.js';
import { start, type Server } from '../apps/server/src/index.js';
import { settled, WebSocket } from './support/wait.js';

const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

interface Gm { send: (m: object) => void; now: () => CombatState }
async function fight(): Promise<Gm> {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f218-'));
  cpSync(join(import.meta.dirname, '..', 'state', 'scene'), join(dir, 'scene'), { recursive: true });
  server = await start(0, { eventsDir: join(dir, 'events'), charactersDir: CHARACTERS, repoDir: dir, stateDir: dir });
  const socket = new WebSocket(`ws://127.0.0.1:${String(server.port)}`);
  const got: FromServer[] = [];
  socket.on('message', (data) => got.push(JSON.parse(String(data)) as FromServer));
  await new Promise((r) => socket.on('open', r));
  socket.send(JSON.stringify({ type: 'hello', role: 'gm' }));
  await settled();
  const send = (m: object): void => socket.send(JSON.stringify(m));
  send({ type: 'combat-start' });
  // Alister well ahead of Sandra; an effect of −20 later puts him well behind her.
  send({ type: 'combat-roll', character: 'alister', roll: 18 });
  send({ type: 'combat-roll', character: 'sandra-vong', roll: 8 });
  await settled();
  const now = (): CombatState => {
    const last = got.flatMap((m) => (m.type === 'combat' && m.combat !== null ? [m.combat] : [])).at(-1);
    if (last === undefined) throw new Error('бою немає');
    return last;
  };
  return { send, now };
}
const step = async (gm: Gm, direction: 'next' | 'back'): Promise<{ turn: string | null; round: number }> => {
  gm.send({ type: 'combat-turn', direction });
  await settled();
  return { turn: gm.now().turn, round: gm.now().round };
};
const slower = { id: 'e1', source: 'Стимулятор скінчився', target: 'initiative', bonus: -20, until: 'fight' };

describe('F-218 хто вже ходив у цьому раунді, вдруге не ходить', () => {
  it('сходив, переїхав нижче поточного — «Наступний» минає його й починає новий раунд', async () => {
    const gm = await fight();
    expect(await step(gm, 'next')).toEqual({ turn: 'alister', round: 1 });
    expect(await step(gm, 'next')).toEqual({ turn: 'sandra-vong', round: 1 });
    gm.send({ type: 'intent', character: 'alister', changes: { holotableEffects: [slower] } });
    await settled();
    expect(gm.now().order.map((f) => f.id).slice(0, 2), 'черга змінилась одразу').toEqual(['sandra-vong', 'alister']);
    expect(await step(gm, 'next'), 'не другий хід Алістера в раунді 1').toEqual({ turn: 'sandra-vong', round: 2 });
    expect(await step(gm, 'next'), 'у раунді 2 — за новою чергою').toEqual({ turn: 'alister', round: 2 });
  });

  it('«Назад» — це виправлення: повернувся до когось, і ходи після нього знову попереду', async () => {
    const gm = await fight();
    await step(gm, 'next');
    await step(gm, 'next');
    expect(await step(gm, 'back')).toEqual({ turn: 'alister', round: 1 });
    expect(await step(gm, 'next'), 'хід Сандри не загублено').toEqual({ turn: 'sandra-vong', round: 1 });
  });

  const fighter = (id: string, total: number): Fighter => ({ id, kind: 'character', character: id, name: id, total, modifier: 0, roll: total } as unknown as Fighter);
  const state = (over: Partial<CombatState>): CombatState => ({
    round: 1, turn: 'b', order: [fighter('b', 15), fighter('a', 10), fighter('c', 5)], ...over,
  });

  it('хто ходив у раунді — зі сліду ходів; хід, від якого повернулись назад, не рахується', () => {
    expect([...actedThisRound(state({ turns: [{ id: 'a', round: 1, at: 1 }, { id: 'b', round: 1, at: 2 }] }))]).toEqual(['a', 'b']);
    const back = state({ turn: 'a', turns: [{ id: 'a', round: 1, at: 1 }, { id: 'b', round: 1, at: 2 }, { id: 'a', round: 1, at: 3 }] });
    expect([...actedThisRound(back)]).toEqual(['a']);
    expect([...actedThisRound(state({ round: 2, turns: [{ id: 'a', round: 1, at: 1 }] }))], 'минулий раунд не рахується').toEqual([]);
  });

  it('черга без сліду ходів рухається, як завжди', () => {
    // a acted first, then fell below b: with the trail "next" passes a, without it a acts again.
    const turns = [{ id: 'a', round: 1, at: 1 }, { id: 'b', round: 1, at: 2 }];
    expect(nextTurn(state({ turns }), 'next')).toEqual({ turn: 'c', round: 1 });
    expect(nextTurn(state({}), 'next')).toEqual({ turn: 'a', round: 1 });
  });

  it('«коли мій наступний хід» теж знає, що вже ходив: у наступному раунді', () => {
    const turns = [{ id: 'a', round: 1, at: 1 }, { id: 'b', round: 1, at: 2 }];
    expect(nextTurnRound(state({ turns }), 'a'), 'a вже ходив').toBe(2);
    expect(nextTurnRound(state({ turns }), 'c'), 'c ще ні').toBe(1);
  });
});
