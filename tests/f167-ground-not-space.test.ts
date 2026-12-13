// Test for F-167. A fight on the ground is not a fight in space.
//
// The owner, after the game of 13.12.2026: during a ground fight every player's ship tab
// announced that a space battle was under way. The station card even opened itself.
//
// The cause was a prop at the call site. `MyStation` shows that line when it is handed
// `fighting`, and App.tsx handed it `snapshot.combat !== null` — any fight at all. The GM's
// own screen had the test written correctly next to it (`combat.space === true` decides
// which tab its strip jumps to), so only the players were told the wrong thing. Worse, the
// urgent strip right above the card announces the fight without the word "space": two
// lines of the same screen contradicted each other. (The wording itself is in the strings
// below and in the registry entry for F-167; comments here stay English.)
//
// Why nothing caught it. There IS a test for that line — f112 renders MyStation with
// `fighting: true` and checks the wording. It passes, and always would: it writes the prop
// by hand, so the call site is outside what it can see. This test therefore renders the
// WHOLE phone from a snapshot, which is the only place the bug ever existed (F-165).
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { CombatState, Fighter, RoleCard, ShipSummary } from '../packages/protocol/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { loadShips } from '../apps/server/src/ships.js';
import { EMPTY, type Snapshot } from '../apps/web/src/connection.js';
import { GmScreen, PhoneScreen } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const compendium = loadCompendium({ root });
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const summaries = computeSummaries(root, CHARACTERS);
const ship = loadShips(join(import.meta.dirname, 'fixtures', 'ships'), compendium).summaries['mandrivna-zorya'] as ShipSummary;
const pilot = ship.crew.find((c) => c.deployment === 'Pilot')?.character as string;

const card: RoleCard = {
  deployment: 'Pilot', role: '', word: '', rank: 1, specialty: false,
  problems: [], rankFeatures: [], character: pilot, techniques: [], ventures: [],
} as unknown as RoleCard;

const fighter = (character: string): Fighter => ({
  id: character, kind: 'character', character, name: character, modifier: 2,
  roll: 10, total: 12, said: null, counts: 'player', dexterity: 2,
});

/** A fight, on the ground or in space — the only difference the players should feel. */
const fight = (space: boolean): CombatState => ({
  round: 2, turn: null, order: [fighter(pilot)], ...(space ? { space: true } : {}),
} as CombatState);

/** The pilot's phone, on the ship tab, with the party and the ship the server would send. */
function shipTab(combat: CombatState | null): string {
  const snapshot: Snapshot = {
    ...EMPTY,
    characters: Object.fromEntries(Object.keys(summaries).map((slug) => [slug, {}])),
    sheets: summaries,
    ships: { 'mandrivna-zorya': { summary: ship, state: {} } },
    roleCard: card,
    roleActions: [],
    combat,
  };
  const html = renderToStaticMarkup(createElement(PhoneScreen, {
    character: pilot, snapshot, controls: { current: null }, initialView: 'ship',
  } as Parameters<typeof PhoneScreen>[0]));
  return html;
}

const textOf = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('F-167 · наземний бій не показує гравцям космічний', () => {
  it('під час наземного бою на вкладці «Корабель» про космічний бій ні слова', () => {
    const text = textOf(shipTab(fight(false)));
    expect(text, 'саме це гравці й бачили за столом 13.12').not.toContain('Йде космічний бій');
    expect(text, 'станція на місці — зникнути вона не мусила').toContain('Твоя станція');
  });

  it('і картка станції сама не розгортається — це не її бій', () => {
    expect(shipTab(fight(false)), 'наземний').not.toMatch(/<details[^>]*open/);
    expect(shipTab(fight(true)), 'космічний — розгортається').toMatch(/<details[^>]*open/);
  });

  it('у космічному бою все як було', () => {
    const text = textOf(shipTab(fight(true)));
    expect(text).toContain('Йде космічний бій');
    expect(text).toContain('Твоя станція');
  });

  it('без бою — так само тихо', () => {
    const text = textOf(shipTab(null));
    expect(text).not.toContain('Йде космічний бій');
    expect(shipTab(null)).not.toMatch(/<details[^>]*open/);
  });

  it('у майстра на «Кораблі» ініціатива корабля — лише в космічному бою', () => {
    // The same wrong condition sat on the GM's ship panel (App.tsx:586). During a ground
    // fight the crew roll one by one and the ship is not in the order at all, so a line
    // saying "ship initiative: lowest in the crew" is a number about nothing.
    const gmShip = (combat: CombatState | null): string => textOf(renderToStaticMarkup(createElement(GmScreen, {
      snapshot: {
        ...EMPTY,
        characters: Object.fromEntries(Object.keys(summaries).map((slug) => [slug, {}])),
        sheets: summaries,
        ships: { 'mandrivna-zorya': { summary: ship, state: {} } },
        combat,
      },
      controls: { current: null },
      conditionChoices: [],
      initialView: 'ship',
    } as Parameters<typeof GmScreen>[0])));
    expect(gmShip(fight(false)), 'наземний бій — корабель не воює').not.toContain('Ініціатива корабля');
    expect(gmShip(fight(true)), 'космічний — воює').toContain('Ініціатива корабля');
    expect(gmShip(null), 'без бою').not.toContain('Ініціатива корабля');
  });

  it('гравець усе одно знає, що бій іде — смуга над карткою про це каже', () => {
    // Nothing is hidden from the player: the strip above the body names the fight on every
    // tab. On the ground it names a plain fight, in space a space fight — and that is the
    // line the station card used to contradict.
    const ground = textOf(shipTab(fight(false)));
    expect(ground, 'бій іде, і це видно').toContain('Бій');
    expect(ground, 'але не космічний').not.toContain('Космічний бій');
    expect(textOf(shipTab(fight(true))), 'у космосі — своїм іменем').toContain('Космічний бій');
  });
});
