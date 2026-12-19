// Test for F-205. Random evenings: after a restart everything is as it was.
//
// The scenarios of F-009 are the ones somebody thought of. Here nobody thinks: a thousand
// presses in an order no table would come up with — the GM and the players, the fight, the
// ship, the weather, the letters — with the server restarted in between, sometimes as a
// power cut does it, in the middle of a line. The question is always the same: does a
// screen that opens after the restart see exactly what one that opened before it saw? And
// does a screen that was open all along show the same as one that has just opened (F-211)?
//
// The evenings are random but not different each time: the same numbers give the same
// evening, so a red run can be repeated. To look for new ones:
//
//   HOLOTABLE_EVENINGS=300 HOLOTABLE_FIRST_EVENING=1000 npx vitest run f205
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { appendFileSync, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CombatState, FromServer, Handout, SceneNpc, SheetSummary } from '../packages/protocol/src/index.js';
import { start, type Options, type Server } from '../apps/server/src/index.js';
import { Log } from '../apps/server/src/log.js';
import { settled, WebSocket } from './support/wait.js';

const root = join(import.meta.dirname, '..');
const FIXTURES = join(import.meta.dirname, 'fixtures');
const PARTY = ['alister', 'anam-melekh', 'krinzh-dor', 'nigra-4', 'sandra-vong'];
const SHIP = 'mandrivna-zorya';
const ASKED = process.env['HOLOTABLE_EVENINGS'];
const FIRST = Number(process.env['HOLOTABLE_FIRST_EVENING'] ?? 1);
/** Evenings that have already found something: the order of the fight (14), the queued weather (61, 77). */
const REMEMBERED = [14, 61, 77];
const EVENINGS = [
  ...Array.from({ length: Number(ASKED ?? 8) }, (_, i) => FIRST + i),
  ...(ASKED === undefined ? REMEMBERED : []),
];
const PRESSES = 120;

const folders: string[] = [];
let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});
afterAll(() => { for (const dir of folders) rmSync(dir, { recursive: true, force: true }); });

/** The same number gives the same evening (mulberry32). */
function dice(seed: number) {
  let a = seed;
  const next = (): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const upTo = (n: number): number => Math.floor(next() * n);
  return {
    upTo,
    /** From 1 to n, as a die shows it. */
    d: (n: number): number => 1 + upTo(n),
    chance: (p: number): boolean => next() < p,
    one: <T>(list: readonly T[]): T => list[upTo(list.length)] as T,
    some: <T>(list: readonly T[]): T[] => list.filter(() => next() < 0.4),
  };
}
type Dice = ReturnType<typeof dice>;

interface Screen { who: string; got: FromServer[]; send: (m: object) => void; close: () => void }
const last = <T extends FromServer['type']>(screen: Screen, type: T): Extract<FromServer, { type: T }> | undefined =>
  [...screen.got].reverse().find((m) => m.type === type) as Extract<FromServer, { type: T }> | undefined;

async function open(port: number, who: string): Promise<Screen> {
  const socket = new WebSocket(`ws://127.0.0.1:${String(port)}`);
  const got: FromServer[] = [];
  socket.on('message', (data) => got.push(JSON.parse(String(data)) as FromServer));
  await new Promise((r) => socket.once('open', r));
  socket.send(JSON.stringify(who === 'gm' ? { type: 'hello', role: 'gm' } : { type: 'hello', role: 'player', character: who }));
  await settled();
  return { who, got, send: (m) => socket.send(JSON.stringify(m)), close: () => socket.close() };
}

/** Not facts of the game: who is connected, and answers to one press. */
const PASSING = new Set<FromServer['type']>(['clients', 'ack', 'refused', 'session-closed', 'fight-summary', 'rested']);

/** What a screen shows after everything it has been told: the last word on each subject, with the changes put in. */
function shown(screen: Screen): Record<string, unknown> {
  const seen: Record<string, unknown> = {};
  for (const m of screen.got) {
    if (PASSING.has(m.type)) continue;
    if (m.type === 'welcome') seen['session'] = m.session;
    else if (m.type === 'event') {
      const state = seen['state'] as Extract<FromServer, { type: 'state' }>;
      const side = m.event.character in state.characters ? 'characters' : 'companions';
      seen['state'] = { ...state, [side]: { ...state[side], [m.event.character]: m.state } };
    } else if (m.type === 'level-call') {
      // How a call ended is news, told once to whoever was there (F-213): the state is the call.
      const { ended: _, ...call } = m;
      seen[m.type] = call;
    } else seen[m.type] = m;
  }
  return seen;
}

/** What each screen is told when it opens now. */
async function asSeen(port: number): Promise<Record<string, Record<string, unknown>>> {
  const seen: Record<string, Record<string, unknown>> = {};
  for (const who of ['gm', ...PARTY]) {
    const screen = await open(port, who);
    seen[who] = shown(screen);
    screen.close();
  }
  return seen;
}

/** One press of somebody at the table. Many are refused, as at a table; none may break anything. */
function press(roll: Dice, gm: Screen, n: number): { from: string; message: object } {
  const hero = roll.one(PARTY);
  const fight: CombatState | null = last(gm, 'combat')?.combat ?? null;
  const enemies = (fight?.order ?? []).filter((f) => f.kind === 'enemy').map((f) => f.character);
  const npcs: SceneNpc[] = last(gm, 'npcs')?.npcs ?? [];
  const handouts: Handout[] = last(gm, 'handouts')?.handouts ?? [];
  const sheet: SheetSummary | undefined = last(gm, 'sheets')?.sheets[hero];
  const who = (): string => roll.one([hero, hero, 'gm', roll.one(PARTY)]);
  const effect = (): object => ({
    id: `e${String(n)}`, source: 'вечір', target: roll.one(['armorClass', 'initiative', 'attacks', 'save:Wisdom']),
    bonus: roll.one([-2, -1, 1, 2]), until: roll.one(['fight', 'short-rest', 'long-rest', 'manual', 'next-turn']),
  });
  const condition = (): string[] => roll.some(['Prone', 'Poisoned', 'Frightened', 'Blinded']);
  const change = (): object => roll.one<() => object>([
    () => ({ base: { hitPointsLost: 0 }, changes: { hitPointsLost: roll.d(9) } }),
    () => ({ base: { hitPointsLost: 9 }, changes: { hitPointsLost: roll.upTo(9) } }),
    () => ({ changes: { temporaryHitPoints: roll.upTo(12) } }),
    () => ({ changes: { forcePointsUsed: roll.upTo(6), techPointsUsed: roll.upTo(6) } }),
    () => ({ changes: { exhaustion: roll.upTo(4) } }),
    () => ({ changes: { conditions: condition() } }),
    () => ({ changes: { hasInspiration: roll.chance(0.5) } }),
    () => ({ changes: { hitDiceUsed: { d8: roll.upTo(3) } } }),
    () => ({ changes: { holotableEffects: [effect()] } }),
    () => ({ base: { holotableCreditsGiven: 0 }, changes: { holotableCreditsGiven: roll.d(500) } }),
    () => ({ base: { holotableCreditsTaken: 0 }, changes: { holotableCreditsTaken: roll.d(500) } }),
    () => ({ changes: { holotableAlignment: roll.upTo(60) - 30 } }),
    () => ({ changes: { holotableItemsAdded: { 'люлька': roll.d(3), medpac: roll.d(2) } } }),
    () => ({ changes: { holotableAmmoUsed: { 'Blaster pistol': roll.upTo(5) } } }),
  ])();
  const npc = (): object => ({
    id: roll.one(['n1', 'n2', 'n3']), name: roll.one(['Торговець', 'Вартовий', 'Пілот']), wants: '', shown: roll.chance(0.5),
    attitude: roll.one(['friendly', 'indifferent', 'hostile']), modifiers: roll.chance(0.5) ? [{ id: 'm', source: 'кава', target: 'all', bonus: 1 }] : [],
  });
  const power = (): string => roll.one(['central', 'comms', 'engines', 'shields', 'sensors', 'weapons', 'spent']);

  return roll.one<() => { from: string; message: object }>([
    ...Array.from({ length: 6 }, () => () => ({ from: who(), message: { type: 'intent', id: `i${String(n)}`, character: hero, note: 'вечір', ...change() } })),
    () => ({ from: 'gm', message: { type: 'rest', kind: roll.one(['short', 'long']) } }),
    () => ({ from: 'gm', message: { type: 'combat-start', ...(roll.chance(0.3) ? { space: true } : {}) } }),
    () => ({ from: who(), message: { type: 'combat-roll', character: roll.one([hero, ...enemies]), roll: roll.d(20), ...(roll.chance(0.5) ? { said: roll.d(25) } : {}) } }),
    () => ({ from: who(), message: { type: 'combat-roll', character: hero, roll: roll.d(20) } }),
    () => ({ from: 'gm', message: { type: 'combat-turn', direction: roll.chance(0.8) ? 'next' : 'back' } }),
    () => ({ from: 'gm', message: { type: 'combat-turn', direction: 'next' } }),
    () => ({ from: fight?.turn ?? hero, message: { type: 'turn-done' } }),
    () => ({ from: 'gm', message: { type: 'combat-note', turn: fight?.turn ?? hero, round: fight?.round ?? 1, what: 'сховався' } }),
    () => ({ from: 'gm', message: { type: 'enemies-add', monster: 'Вартовий', count: roll.d(2), own: { name: 'Вартовий', ac: 14, hp: 20 } } }),
    () => ({ from: 'gm', message: { type: 'enemy-ships-add', size: roll.one(['Tiny', 'Small', 'Medium']), tier: roll.upTo(2), count: 1 } }),
    () => ({ from: 'gm', message: { type: 'enemy-damage', enemy: roll.one([...enemies, 'ніхто']), amount: roll.upTo(16) - 5 } }),
    () => ({ from: 'gm', message: { type: 'enemy-conditions', enemy: roll.one([...enemies, 'ніхто']), conditions: condition() } }),
    () => ({ from: 'gm', message: { type: 'enemy-effects', enemy: roll.one([...enemies, 'ніхто']), effects: [effect()] } }),
    () => ({ from: 'gm', message: roll.chance(0.3) ? { type: 'combat-end' } : { type: 'enemy-remove', enemy: roll.one([...enemies, 'ніхто']) } }),
    () => ({ from: hero, message: { type: 'attack-roll', character: hero, weapon: sheet?.attacks?.[0]?.name ?? 'кулак', roll: roll.d(20) } }),
    () => ({ from: who(), message: { type: 'death-save', character: hero, roll: roll.d(20) } }),
    () => ({ from: who(), message: { type: 'use-item', character: hero, item: roll.one(['люлька', 'medpac', 'Стимулятор']) } }),
    () => ({ from: who(), message: { type: 'drop-item', character: hero, item: roll.one(['люлька', 'medpac']), count: 1 } }),
    () => ({ from: who(), message: { type: 'use-feature', character: hero, feature: roll.one(['Rage', 'Motivating Diplomat']), allies: roll.some(PARTY) } }),
    () => ({ from: 'gm', message: { type: 'handout-send', title: 'Лист', text: `текст ${String(n)}`, to: roll.some(PARTY) } }),
    () => ({ from: 'gm', message: { type: 'handout-withdraw', handout: roll.one([...handouts.map((h) => h.id), 'ніщо']), from: roll.some(PARTY) } }),
    () => ({ from: who(), message: { type: 'chat-send', members: [hero, roll.one([...PARTY, 'gm'])], text: `слово ${String(n)}` } }),
    () => ({ from: 'gm', message: { type: 'npc-set', npc: npc() } }),
    () => ({ from: hero, message: { type: 'npc-use', npc: roll.one([...npcs.map((x) => x.id), 'ніхто']), character: hero, item: 'люлька' } }),
    () => ({ from: 'gm', message: roll.chance(0.3) ? { type: 'npcs-clear' } : { type: 'npc-remove', npc: roll.one([...npcs.map((x) => x.id), 'ніхто']) } }),
    () => ({ from: 'gm', message: { type: 'weather-set', weather: roll.one(['para', 'spiv', null, 'ніяка']) } }),
    () => ({ from: 'gm', message: { type: 'weather-roll', why: roll.one(['move', 'check', 'queue']), value: roll.d(4) } }),
    () => ({ from: 'gm', message: { type: 'ship-damage', ship: SHIP, amount: roll.upTo(30) - 5, attack: roll.chance(0.5) } }),
    () => ({ from: who(), message: { type: 'ship-set', ship: SHIP, changes: { fuelUsed: roll.upTo(6) } } }),
    () => ({ from: who(), message: { type: 'ship-power', ship: SHIP, from: power(), to: power() } }),
    () => ({ from: 'gm', message: { type: 'ship-turn', ship: SHIP, regenerate: roll.chance(0.5) } }),
    () => ({ from: 'gm', message: { type: 'crew-set', ship: SHIP, deployment: roll.one(['Pilot', 'Gunner', 'Technician']), character: roll.one([hero, null]) } }),
    () => ({ from: 'gm', message: { type: 'counts-set', character: hero, who: roll.one(['app', 'player']) } }),
    () => ({ from: 'gm', message: roll.chance(0.5) ? { type: 'level-call', characters: roll.some(PARTY) } : { type: 'level-cancel' } }),
    () => ({ from: 'gm', message: { type: 'ask', character: hero, gap: sheet?.choices?.[0]?.text ?? 'нема' } }),
    () => ({ from: 'gm', message: { type: roll.chance(0.2) ? 'close-session' : 'throw-done' } }),
  ])();
}

async function evening(seed: number): Promise<{ written: number; restarts: number }> {
  const roll = dice(seed);
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f205-'));
  folders.push(dir);
  cpSync(join(FIXTURES, 'characters'), join(dir, 'characters'), { recursive: true });
  cpSync(join(FIXTURES, 'ships'), join(dir, 'ships'), { recursive: true });
  for (const part of ['scene', 'homebrew', 'i18n']) cpSync(join(root, 'state', part), join(dir, part), { recursive: true });
  const options: Options = {
    eventsDir: join(dir, 'events'), charactersDir: join(dir, 'characters', 'source-exports'), shipsDir: join(dir, 'ships'),
    repoDir: dir, stateDir: dir, saveDir: join(dir, 'saved'), storyDir: join(dir, 'no-story'),
  };
  let restarts = 0;
  let pressed = 0;

  server = await start(0, options);
  while (pressed < PRESSES) {
    const screens = new Map<string, Screen>();
    for (const who of ['gm', ...PARTY]) screens.set(who, await open(server.port, who));
    const gm = screens.get('gm') as Screen;
    for (let left = 20 + roll.upTo(30); left > 0; left -= 1, pressed += 1) {
      const { from, message } = press(roll, gm, pressed);
      (screens.get(from) ?? gm).send(message);
      // Sometimes several presses land before anybody has seen the first.
      if (roll.chance(0.6)) await settled();
    }
    await settled();
    for (const screen of screens.values()) {
      expect(screen.got.filter((m) => m.type === 'error'), `вечір ${String(seed)}: сервер спіткнувся`).toEqual([]);
    }
    const before = await asSeen(server.port);
    for (const [who, screen] of screens) {
      // It was open all along; the other has just opened. The feed's history is sent only at opening.
      const { session: _, history: __, ...all } = shown(screen);
      const { session: ___, history: ____, ...fresh } = before[who] as Record<string, unknown>;
      expect(all, `вечір ${String(seed)}: екран ${who}, відкритий увесь час, показує не те, що щойно відкритий`).toEqual(fresh);
      screen.close();
    }
    await server.close();
    // The power went out: the line being written then stays without its end.
    if (roll.chance(0.5)) appendFileSync(new Log(options.eventsDir as string).file, '{"id":"cut","type":"combat.ro', 'utf8');
    server = await start(0, options);
    restarts += 1;
    const after = await asSeen(server.port);
    expect(after, `вечір ${String(seed)}, перезапуск ${String(restarts)}`).toEqual(before);
  }
  const { events, corruptLines: _torn, ...others } = new Log(options.eventsDir as string).readAll();
  const written = events.length + Object.values(others).reduce((sum, lines) => sum + lines.length, 0);
  const intents = events.flatMap((e) => (e.intent === undefined ? [] : [e.intent]));
  expect(new Set(intents).size, `вечір ${String(seed)}: зміна записана двічі`).toBe(intents.length);
  await server.close();
  server = null;
  return { written, restarts };
}

describe('F-205 випадкові вечори: після перезапуску все те саме', () => {
  it.each(EVENINGS)('вечір %i', async (seed) => {
    const { written, restarts } = await evening(seed);
    expect(written, 'вечір справді щось міняв').toBeGreaterThan(15);
    expect(restarts).toBeGreaterThan(1);
  });
});
