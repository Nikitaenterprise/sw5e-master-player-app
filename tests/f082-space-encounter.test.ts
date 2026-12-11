// Test for F-082. A space encounter: the fight generator with ships instead of creatures.
//
// The owner's check: start a space fight on the ship tab → "generate a space encounter" →
// a difficulty → a list of enemy ships by size and tier, with a sentence saying how long
// "Мандрівна Зоря" takes to shoot them down and they her; "into the queue" → the ships are
// in the fight. So: our ship is one fighter — hull and shields as they are now, every gun
// it can man fired once a round (the book: once per weapon), the pilot at the helm; an
// empty station is named; the enemies are the ships the space fight builds from the book
// (F-124), weighed at our armour class; ships far over the budget are left out; the server
// answers the GM only, in the ship's words, with the size and tier to queue each group by;
// queueing them is the ordinary "add enemy ships"; the ground generator is untouched.
import { describe, it, expect, afterEach } from 'vitest';
import WebSocket from 'ws';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { CombatState, EncounterProposal, FromServer, ShipSummary } from '../packages/protocol/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import {
  ASSUMED_ENEMY_SHIP_ARMOR_CLASS, ENEMY_GUNNER_BONUS, computeShip, crewGaps, enemyShip, enemyShipProfiles,
  fittingShips, hitChance, parseShipKey, shipKey, shipPartyProfile, shotsOf, type CrewSeat,
} from '../packages/engine/src/index.js';
import { loadShips } from '../apps/server/src/ships.js';
import { start, type Server } from '../apps/server/src/index.js';
import { Generator } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const FROZEN = join(import.meta.dirname, 'fixtures');
const compendium = loadCompendium({ root });
const zorya = loadShips(join(FROZEN, 'ships'), compendium).summaries['mandrivna-zorya'] as ShipSummary;
const crew: CrewSeat[] = [
  { character: 'nigra-4', name: 'Нигра', deployment: 'Pilot', proficiencyBonus: 2 },
  { character: 'alister', name: 'Алістер', deployment: 'Gunner', proficiencyBonus: 2 },
  { character: 'anam-melekh', name: 'Анам', deployment: 'Mechanic', proficiencyBonus: 2 },
  { character: 'sandra-vong', name: 'Сандра', deployment: 'Operator', proficiencyBonus: 2 },
];
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/\s+/g, ' ');

let server: Server | null = null;
const sockets: WebSocket[] = [];
afterEach(async () => {
  for (const s of sockets.splice(0)) s.terminate();
  await server?.close();
  server = null;
});

async function screen(port: number, hello: object): Promise<{ got: FromServer[]; send: (m: object) => void }> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}`);
  sockets.push(socket);
  const got: FromServer[] = [];
  socket.on('message', (b) => got.push(JSON.parse(b.toString('utf8')) as FromServer));
  await new Promise((r) => socket.on('open', r));
  socket.send(JSON.stringify({ type: 'hello', ...hello }));
  await until(() => got.some((m) => m.type === 'welcome'));
  return { got, send: (m) => socket.send(JSON.stringify(m)) };
}

async function until(check: () => boolean, ms = 8000): Promise<void> {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
  expect(check(), 'умова не настала вчасно').toBe(true);
}

describe('F-082 космічна зустріч', () => {
  it('наш корабель — один боєць: корпус і щити зараз, кожна гармата раз за раунд, пілот за штурвалом', () => {
    const shots = shotsOf(zorya, crew);
    expect(zorya.weapons).toHaveLength(2);
    expect(shots.map((s) => s.by), 'навідник перший, пілот не стріляє').toEqual(['Алістер', 'Анам']);
    expect(shots.every((s) => s.toHit === zorya.weaponAbilityModifier + 2)).toBe(true);
    const fresh = shipPartyProfile(zorya, {}, crew);
    const max = zorya.hull.max + (zorya.shields?.max ?? 0);
    expect(fresh.hitPointsMax).toBe(max);
    expect(fresh.hitPointsNow).toBe(max);
    const one = hitChance(zorya.weaponAbilityModifier + 2, ASSUMED_ENEMY_SHIP_ARMOR_CLASS) * 6.5;
    expect(fresh.damagePerRound, 'дві гармати 1d10 + 1').toBeCloseTo(2 * one, 1);
    expect(fresh.explain.notes.join(' ')).toContain('Пілот тримає штурвал');

    const beaten = shipPartyProfile(zorya, { hullPointsLost: 10, shieldPointsLost: 99 }, crew);
    expect(beaten.hitPointsNow, 'щити до нуля, корпус мінус 10').toBe(zorya.hull.max - 10);
    expect(beaten.freshness).toBeLessThan(1);
    expect(shipPartyProfile(zorya, { hullPointsLost: 999 }, crew).damagePerRound, 'корпус на нулі — не стріляє').toBe(0);
  });

  it('порожня станція — названа діра; без навідника гармату бере інший', () => {
    expect(crewGaps(crew)).toEqual({ pilot: false, gunner: false, mechanic: false, operator: false });
    const noGunner = crew.filter((seat) => seat.deployment !== 'Gunner');
    expect(crewGaps(noGunner).gunner).toBe(true);
    expect(shotsOf(zorya, noGunner).map((s) => s.by)).toEqual(['Анам', 'Сандра']);
    expect(shipPartyProfile(zorya, {}, noGunner).explain.notes.join(' ')).toContain('Навідника немає');
    expect(shotsOf(zorya, [crew[0] as CrewSeat]), 'на борту лише пілот — стріляти нікому').toEqual([]);
  });

  it('вороги — кораблі, зібрані з книги так само, як у космічному бою (F-124), і зважені по нашому КБ', () => {
    const fleet = enemyShipProfiles(compendium, zorya.armorClass, zorya.tier);
    const small = fleet.find((p) => p.key === shipKey('Small', 0));
    const built = computeShip(enemyShip(compendium, 'Small', 0, 'Small', 'x'), compendium);
    expect(small?.hitPoints).toBe(built.hull.max + (built.shields?.max ?? 0));
    expect(small?.name).toBe('Small, тір 0');
    const expected = built.weapons.reduce((t, w) => t + hitChance(built.weaponAbilityModifier + ENEMY_GUNNER_BONUS, zorya.armorClass) * (w.damage === '1d10 + 1' ? 6.5 : 0), 0);
    if (expected > 0) expect(small?.damagePerRound).toBeCloseTo(expected, 1);
    expect(new Set(fleet.map((p) => p.key.split(':')[0]))).toEqual(new Set(['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan']));
    expect(Math.max(...fleet.map((p) => Number(p.key.split(':')[1]))), 'тір — до двох вище нашого').toBe(Math.max(1, zorya.tier + 2));
    expect(parseShipKey('Small:0')).toEqual({ size: 'Small', tier: 0 });
    expect(parseShipKey('Planet:0')).toBeNull();
  });

  it('кораблі, що самі по собі в півтора раза більші за весь бюджет, не пропонуються', () => {
    const fleet = enemyShipProfiles(compendium, zorya.armorClass, zorya.tier);
    const fit = fittingShips(fleet, 20);
    expect(fit.length).toBeGreaterThan(0);
    expect(fit.every((p) => p.hitPoints <= 30)).toBe(true);
    expect(fittingShips(fleet, 1).map((p) => p.key), 'нічого не влазить — лишається найменший').toEqual([shipKey('Tiny', 0)]);
  });

  it('сервер: космічна пропозиція — лише майстру, словами корабля, з розміром і тіром на кожну групу; у чергу — звичайне «додати кораблі»', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'holotable-f082-'));
    server = await start(0, {
      eventsDir: join(dir, 'events'), charactersDir: join(FROZEN, 'characters', 'source-exports'), repoDir: dir,
      stateDir: dir, shipsDir: join(FROZEN, 'ships'), sessionNumber: 1,
    });
    const player = await screen(server.port, { role: 'player', character: 'alister' });
    player.send({ type: 'generate-encounter', difficulty: 'normal', space: true });
    await until(() => player.got.some((m) => m.type === 'refused'));

    const gm = await screen(server.port, { role: 'gm' });
    gm.send({ type: 'generate-encounter', difficulty: 'normal', seed: 7, space: true });
    await until(() => gm.got.some((m) => m.type === 'encounter-proposal'));
    const proposal = gm.got.find((m) => m.type === 'encounter-proposal') as EncounterProposal;
    expect(proposal.space).toEqual({ ship: 'mandrivna-zorya', name: 'Мандрівна Зоря' });
    expect(proposal.party.hitPointsMax).toBe(zorya.hull.max + (zorya.shields?.max ?? 0));
    expect(proposal.encounter?.why).toContain('«Мандрівна Зоря» зіб\'є їх');
    expect(proposal.encounter?.notes.join(' ')).toContain('F-124');
    expect(proposal.encounter?.notes.join(' ')).not.toContain('з бестіарію');
    const groups = proposal.encounter?.groups ?? [];
    expect(groups.length).toBeGreaterThan(0);
    expect(groups.every((g) => g.ship !== undefined && g.key === shipKey(g.ship.size, g.ship.tier))).toBe(true);

    gm.send({ type: 'generate-encounter', difficulty: 'normal', seed: 7 });
    await until(() => gm.got.filter((m) => m.type === 'encounter-proposal').length === 2);
    const ground = gm.got.filter((m) => m.type === 'encounter-proposal').at(-1) as EncounterProposal;
    expect(ground.space, 'на землі — як було').toBeUndefined();
    expect(ground.encounter?.groups.every((g) => g.ship === undefined)).toBe(true);

    gm.send({ type: 'combat-start', space: true });
    for (const group of groups) gm.send({ type: 'enemy-ships-add', size: group.ship?.size, tier: group.ship?.tier, count: group.count });
    const want = groups.reduce((t, g) => t + g.count, 0);
    const ships = (): number => ((gm.got.filter((m) => m.type === 'combat').at(-1) as { combat: CombatState | null } | undefined)?.combat?.order ?? [])
      .filter((f) => f.enemy?.ship !== undefined).length;
    await until(() => ships() === want);
  });

  it('екран: «Згенерувати космічну зустріч» — без теми й виклику, кораблі розміром і тіром; чужу пропозицію не показує', () => {
    const proposal: EncounterProposal = {
      type: 'encounter-proposal', difficulty: 'normal', seed: 7, theme: 'any', goal: 'destroy', goalNote: '', challenge: false,
      gaps: [{ key: 'mechanic', uk: 'механіка немає — корпус у бою ніхто не латає (Patch)' }],
      budget: { rounds: 3, enemyHitPoints: 20, enemyDamagePerRound: 6, hitPointsAtStake: 18, notes: [] },
      party: { standing: 1, hitPointsNow: 60, hitPointsMax: 60, damagePerRound: 6.5, armorClassAverage: 11, freshness: 1, explain: { total: 6.5, parts: [], notes: ['Пілот тримає штурвал.'] } },
      encounter: {
        groups: [{ key: 'Tiny:1', name: 'Tiny, тір 1', count: 2, hitPointsEach: 11, armorClass: 10, challenge: 'тір 1', damagePerRoundEach: 3.3, ship: { size: 'Tiny', tier: 1 } }],
        hitPoints: 22, damagePerRound: 6.6, fit: { hitPoints: 1.1, damage: 1.1 }, why: '«Мандрівна Зоря» зіб\'є їх приблизно за 3.4 раунд(и)', notes: [],
      },
      space: { ship: 'mandrivna-zorya', name: 'Мандрівна Зоря' },
    };
    const space = text(renderToStaticMarkup(createElement(Generator, {
      generate: () => undefined, proposal, add: () => undefined, space: { addShips: () => undefined },
    })));
    expect(space).toContain('Згенерувати космічну зустріч');
    expect(space).not.toContain('Хто');
    expect(space).not.toContain('слабкому місцю');
    expect(space, 'ті самі слова, що в блоці ворожих кораблів').toContain('Ворожий корабель · крихітний (Tiny) · тір 1 × 2');
    expect(space).toContain('механіка немає');
    expect(space).toContain('«Мандрівна Зоря»: 60 з 60 корпусу й щитів');
    const ground = text(renderToStaticMarkup(createElement(Generator, { generate: () => undefined, proposal, add: () => undefined })));
    expect(ground, 'наземний генератор не показує космічну пропозицію').not.toContain('Ворожий корабель');
    expect(ground).toContain('Згенерувати бій');
  });
});
