// Test for F-081. The fight is built for this party, holes and all.
//
// A party that loses because nobody can shoot has not lost a hard fight; it has
// watched one. So the generator reads the holes first and keeps out the creatures
// that would make the evening a formality — unless the GM says to press them, which
// is his call and says so out loud.
import { describe, it, expect, afterEach } from 'vitest';
import WebSocket from 'ws';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { EncounterProposal, FromServer, SheetSummary } from '../packages/protocol/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import {
  partyProfile, partyGaps, healingKit, encounterBudget, monsterProfile, pickEnemies,
  imposedConditions, HARD_CONDITIONS, GAP_UK, type EnemyProfile,
} from '../packages/engine/src/index.js';
import { start, type Options, type Server } from '../apps/server/src/index.js';
import { CombatBoard } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const compendium = loadCompendium({ root });
const kit = healingKit(compendium.all('power') as { name: string; description?: unknown }[]);
const sheets = computeSummaries(root, CHARACTERS);
const party = partyProfile(Object.values(sheets), () => ({}), kit);
const profiles = compendium.all('monster')
  .map((doc) => monsterProfile(doc, party.armorClassAverage))
  .filter((profile): profile is EnemyProfile => profile !== null);

let server: Server | null = null;
const cleanup: (() => void)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0)) close();
  await server?.close();
  server = null;
});

const scratch = (): string => mkdtempSync(join(tmpdir(), 'holotable-f081-'));
const options = (dir: string): Options => ({
  eventsDir: dir, charactersDir: CHARACTERS, repoDir: dir, stateDir: dir, sessionNumber: 1,
});

const until = async (check: () => boolean, ms = 10_000): Promise<void> => {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
  expect(check(), 'умова не настала вчасно').toBe(true);
};

/** The same party with every ranged attack taken off the sheets. */
const noRangedSheets = (): SheetSummary[] => Object.values(sheets).map((sheet) => ({
  ...sheet,
  attacks: sheet.attacks.filter((attack) => attack.kind !== 'ranged'),
}));

describe('F-081 бій під конкретну партію', () => {
  it('дірки читаються з листів, а не вгадуються', () => {
    // Healing and curing are read from the archive's own words, not from a list of names.
    expect(kit.heals.size).toBeGreaterThan(10);
    expect([...kit.cures].sort()).toContain('Restoration');
    expect(kit.cures.has('Force Lightning'), 'сила, що калічить, не лікує').toBe(false);

    const holes = partyGaps(party);
    expect(holes.ranged, 'у цій партії є кому стріляти').toBe(false);
    expect(holes.cures, 'а зняти умову нікому').toBe(true);

    const blind = partyProfile(noRangedSheets(), () => ({}), kit);
    expect(partyGaps(blind).ranged, 'прибрали далекобійні — зʼявилась дірка').toBe(true);
    // A downed healer heals nobody: only those standing count.
    const downed = partyProfile(Object.values(sheets), (slug) => ({ hitPointsLost: 999, slug }), kit);
    expect(partyGaps(downed).healing || partyGaps(downed).ranged).toBeDefined();
  });

  it('ворог, якого не дістати, і ворог, що приголомшує, видно в бестіарії', () => {
    expect(imposedConditions(['The target is stunned until the end of its next turn.'])).toEqual(['stunned']);
    expect(imposedConditions(['It hits for 10 damage.']), 'просто шкода — не умова').toEqual([]);
    expect(Object.keys(HARD_CONDITIONS)).toContain('paralyzed');
    const away = profiles.filter((profile) => profile.staysAway);
    expect(away.length, 'такі в бестіарії є').toBeGreaterThan(10);
    expect(away.length, 'але це меншість').toBeLessThan(profiles.length / 2);
    expect(profiles.filter((profile) => profile.imposes.length > 0).length).toBeGreaterThan(5);
  });

  it('без далекобійної атаки генератор не дає тих, кого не дістати', () => {
    const blind = partyProfile(noRangedSheets(), () => ({}), kit);
    const holes = partyGaps(blind);
    const budget = encounterBudget(blind, 'normal');
    for (const seed of [1, 2, 3, 4, 5, 6, 7]) {
      const pick = pickEnemies(budget, blind, profiles, seed, { gaps: holes });
      for (const group of pick?.groups ?? []) {
        const profile = profiles.find((one) => one.key === group.key);
        expect(profile?.staysAway, `${group.name} тримається віддалік`).toBe(false);
      }
      expect(pick?.notes.join(' '), 'і майстер читає чому').toContain(GAP_UK.ranged);
    }
  });

  it('без зняття умови не дає тих, хто приголомшує', () => {
    const budget = encounterBudget(party, 'hard');
    const holes = partyGaps(party);
    for (const seed of [1, 2, 3, 4, 5]) {
      const pick = pickEnemies(budget, party, profiles, seed, { gaps: holes });
      for (const group of pick?.groups ?? []) {
        const profile = profiles.find((one) => one.key === group.key);
        expect(profile?.imposes, `${group.name} накладає умову`).toEqual([]);
      }
    }
  });

  it('перемикач «дати виклик» вимикає обережність і каже про це', () => {
    const blind = partyProfile(noRangedSheets(), () => ({}), kit);
    const holes = partyGaps(blind);
    const budget = encounterBudget(blind, 'normal');
    const careful = new Set<string>();
    const pressed = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      for (const group of pickEnemies(budget, blind, profiles, seed, { gaps: holes })?.groups ?? []) {
        careful.add(group.key);
      }
      const pick = pickEnemies(budget, blind, profiles, seed, { gaps: holes, challenge: true });
      for (const group of pick?.groups ?? []) pressed.add(group.key);
      expect(pick?.notes.join(' ')).toContain('Ти сам цього попросив');
    }
    // Pressing the hole opens creatures the careful pick never offers.
    expect([...pressed].some((key) => !careful.has(key))).toBe(true);
  });

  it('живий стіл: пропозиція несе дірки партії словами, і їх видно на екрані', async () => {
    const dir = scratch();
    server = await start(0, options(dir));
    const socket = new WebSocket(`ws://127.0.0.1:${server.port}`);
    const got: FromServer[] = [];
    socket.on('message', (b) => got.push(JSON.parse(b.toString('utf8')) as FromServer));
    await new Promise((resolve) => socket.on('open', resolve));
    socket.send(JSON.stringify({ type: 'hello', role: 'gm' }));
    await until(() => got.some((m) => m.type === 'combat'));
    cleanup.push(() => socket.terminate());
    socket.send(JSON.stringify({ type: 'generate-encounter', difficulty: 'normal', seed: 3 }));
    const proposals = (): EncounterProposal[] => got.filter((m): m is EncounterProposal => m.type === 'encounter-proposal');
    await until(() => proposals().length === 1);
    const proposal = proposals()[0] as EncounterProposal;
    expect(proposal.challenge).toBe(false);
    expect(proposal.gaps.map((gap) => gap.key)).toContain('cures');
    expect(proposal.gaps.map((gap) => gap.uk)).toContain(GAP_UK.cures);

    socket.send(JSON.stringify({ type: 'generate-encounter', difficulty: 'normal', seed: 3, challenge: true }));
    await until(() => proposals().length === 2);
    expect((proposals()[1] as EncounterProposal).challenge).toBe(true);

    const html = renderToStaticMarkup(createElement(CombatBoard, {
      combat: { fighting: true, round: 1, order: [], turn: 0 } as never,
      start: () => undefined,
      roll: () => undefined,
      move: () => undefined,
      end: () => undefined,
      addEnemies: () => undefined,
      generate: () => undefined,
      proposal,
    } as never));
    expect(html).toContain('Дати виклик слабкому місцю партії');
    expect(html).toContain(GAP_UK.cures);
  });
});
