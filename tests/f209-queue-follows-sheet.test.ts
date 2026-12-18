// Test for F-209. The queue on every screen is the queue the server goes by.
//
// The order of a fight is worked out from the sheets each time it is asked for (ADR 0003).
// So when a sheet changes in the middle of a fight — a stimulant, "+2 Dexterity" — the
// server's order changes with it. The screens got the new sheet but not the new order, and
// showed the old one until somebody did something in the fight; a phone reloaded in the
// meantime showed another queue than the one next to it. Found by the random evenings (F-205).
import { afterEach, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CombatState, FromServer } from '../packages/protocol/src/index.js';
import { start, type Server } from '../apps/server/src/index.js';
import { settled, WebSocket } from './support/wait.js';

const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

interface Screen { send: (m: object) => void; fights: () => CombatState[]; order: () => string[] }
async function open(hello: object): Promise<Screen> {
  const socket = new WebSocket(`ws://127.0.0.1:${String(server?.port)}`);
  const got: FromServer[] = [];
  socket.on('message', (data) => got.push(JSON.parse(String(data)) as FromServer));
  await new Promise((r) => socket.on('open', r));
  socket.send(JSON.stringify({ type: 'hello', ...hello }));
  await settled();
  const fights = (): CombatState[] => got.flatMap((m) => (m.type === 'combat' && m.combat !== null ? [m.combat] : []));
  return {
    send: (m) => socket.send(JSON.stringify(m)), fights,
    order: () => (fights().at(-1)?.order ?? []).map((f) => `${f.id} ${String(f.total)}`),
  };
}
async function fight(): Promise<{ gm: Screen; phone: Screen }> {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f209-'));
  cpSync(join(import.meta.dirname, '..', 'state', 'scene'), join(dir, 'scene'), { recursive: true });
  server = await start(0, { eventsDir: join(dir, 'events'), charactersDir: CHARACTERS, repoDir: dir, stateDir: dir });
  const gm = await open({ role: 'gm' });
  const phone = await open({ role: 'player', character: 'krinzh-dor' });
  gm.send({ type: 'combat-start' });
  for (const character of ['alister', 'sandra-vong']) gm.send({ type: 'combat-roll', character, roll: 10 });
  await settled();
  return { gm, phone };
}
const faster = { id: 'e1', source: 'Стимулятор', target: 'initiative', bonus: 15, until: 'fight' };

describe('F-209 черга бою йде за листом на всіх екранах одразу', () => {
  it('ефект посеред бою пересуває людину в черзі — і майстер, і телефони бачать те саме, що щойно відкритий екран', async () => {
    const { gm, phone } = await fight();
    const last = (gm.order()[1] ?? '').split(' ')[0] as string;
    gm.send({ type: 'intent', character: last, changes: { holotableEffects: [faster] } });
    await settled();
    expect(gm.order()[0], 'тепер перший').toMatch(new RegExp(`^${last} `));
    const fresh = await open({ role: 'gm' });
    expect(gm.order()).toEqual(fresh.order());
    expect(phone.order(), 'і на телефоні').toEqual(fresh.order());

    gm.send({ type: 'intent', character: last, changes: { holotableEffects: [] } });
    await settled();
    expect(phone.order()[1], 'ефект зняли — став на місце').toMatch(new RegExp(`^${last} `));
  });

  it('зміна, яка черги не чіпає, зайвого не надсилає', async () => {
    const { gm, phone } = await fight();
    const before = phone.fights().length;
    gm.send({ type: 'intent', character: 'alister', changes: { holotableEffects: [{ ...faster, target: 'skill:Persuasion' }] } });
    gm.send({ type: 'intent', character: 'alister', changes: { temporaryHitPoints: 5 } });
    await settled();
    expect(phone.fights().length).toBe(before);
  });
});
