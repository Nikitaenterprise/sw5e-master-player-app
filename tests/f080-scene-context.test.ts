// Test for F-080. Who shows up, and what winning means.
//
// Two knobs, both of them the GM's: the theme says who comes out of the bestiary, so a
// tropical bath house does not produce an ice creature, and the goal says what the
// fight is for, because "hold the door for three rounds" is not the fight "kill them
// all" is, even at the same difficulty.
import { describe, it, expect, afterEach } from 'vitest';
import WebSocket from 'ws';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { EncounterProposal, FromServer } from '../packages/protocol/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import {
  partyProfile, encounterBudget, monsterProfile, pickEnemies, applyGoal, themesOf,
  THEMES, GOALS, GOAL_UK, GOAL_WIN, GOAL_SHAPE, CROWD_SIZE, type EnemyProfile,
} from '../packages/engine/src/index.js';
import { start, type Options, type Server } from '../apps/server/src/index.js';
import { CombatBoard } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const compendium = loadCompendium({ root });
const sheets = computeSummaries(root, CHARACTERS);
const party = partyProfile(Object.values(sheets));
const docs = compendium.all('monster');
const profiles = docs
  .map((doc) => monsterProfile(doc, party.armorClassAverage))
  .filter((profile): profile is EnemyProfile => profile !== null);

let server: Server | null = null;
const cleanup: (() => void)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0)) close();
  await server?.close();
  server = null;
});

const scratch = (): string => mkdtempSync(join(tmpdir(), 'holotable-f080-'));
const options = (dir: string): Options => ({
  eventsDir: dir, charactersDir: CHARACTERS, repoDir: dir, stateDir: dir, sessionNumber: 1,
});

const until = async (check: () => boolean, ms = 10_000): Promise<void> => {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
  expect(check(), 'умова не настала вчасно').toBe(true);
};

async function gmScreen(port: number) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}`);
  const got: FromServer[] = [];
  socket.on('message', (b) => got.push(JSON.parse(b.toString('utf8')) as FromServer));
  await new Promise((resolve) => socket.on('open', resolve));
  socket.send(JSON.stringify({ type: 'hello', role: 'gm' }));
  await until(() => got.some((m) => m.type === 'combat'));
  cleanup.push(() => socket.terminate());
  return {
    send: (message: object) => socket.send(JSON.stringify(message)),
    proposals: (): EncounterProposal[] => got.filter((m): m is EncounterProposal => m.type === 'encounter-proposal'),
  };
}

const themesIn = (keys: string[]): string[] => keys.flatMap((key) => {
  const doc = compendium.get('monster', key);
  return doc === undefined ? [] : themesOf((doc['types'] as string[] | undefined) ?? [], doc.name);
});

describe('F-080 контекст сцени', () => {
  it('кожна істота бестіарію стоїть хоча б в одній темі', () => {
    const homeless = profiles.filter((profile) => profile.themes.length === 0);
    expect(homeless.map((profile) => profile.name).slice(0, 5), 'нікого не загубили').toEqual([]);
    // Two themes share the humanoid type and must not overlap: the garrison is the
    // Imperial side, the band is everyone else with a face.
    const both = profiles.filter((p) => p.themes.includes('garrison') && p.themes.includes('band'));
    expect(both.map((profile) => profile.name)).toEqual([]);
    for (const theme of THEMES) {
      expect(profiles.filter((p) => p.themes.includes(theme.key)).length, theme.key).toBeGreaterThan(3);
    }
  });

  it('тема «банда» дає людей, а не звірів — і навпаки', () => {
    const budget = encounterBudget(party, 'normal');
    for (const seed of [1, 2, 3, 4, 5]) {
      const band = pickEnemies(budget, party, profiles, seed, { theme: 'band' });
      const keys = (band?.groups ?? []).map((group) => group.key);
      expect(keys.length, `зерно ${String(seed)}`).toBeGreaterThan(0);
      expect(themesIn(keys)).not.toContain('beasts');
      for (const key of keys) expect(themesIn([key]), key).toContain('band');

      const beasts = pickEnemies(budget, party, profiles, seed, { theme: 'beasts' });
      for (const group of beasts?.groups ?? []) {
        expect(themesIn([group.key]), group.name).toContain('beasts');
      }
    }
  });

  it('тема пишеться в поясненні, а невідома тема не валить генератор', () => {
    const budget = encounterBudget(party, 'normal');
    const droids = pickEnemies(budget, party, profiles, 11, { theme: 'droids' });
    expect(droids?.notes.join(' ')).toContain('Дроїди');
    const whatever = pickEnemies(budget, party, profiles, 11, { theme: 'піраньї' });
    expect(whatever, 'невідома тема — беремо з усіх, а не падаємо').not.toBeNull();
    expect(whatever?.notes.join(' ')).not.toContain('піраньї');
  });

  it('мета змінює бій: тікати дешевше, триматись — довше', () => {
    const base = encounterBudget(party, 'normal');
    expect(applyGoal(base, 'destroy')).toEqual(base);
    const escape = applyGoal(base, 'escape');
    const hold = applyGoal(base, 'hold');
    expect(escape.enemyHitPoints, 'тікати — менше ворога добивати').toBeLessThan(base.enemyHitPoints);
    expect(escape.enemyDamagePerRound, 'але тиснути мусять сильніше').toBeGreaterThan(base.enemyDamagePerRound);
    expect(hold.enemyHitPoints, 'триматись — вороги мусять пережити раунди').toBeGreaterThan(base.enemyHitPoints);
    expect(hold.notes.join(' ')).toContain(GOAL_WIN.hold);
    for (const goal of GOALS) {
      expect(GOAL_UK[goal].length, goal).toBeGreaterThan(3);
      expect(GOAL_WIN[goal], goal).toContain(' ');
    }
  });

  it('мета «не пустити» ставить тіла, а не одного чемпіона', () => {
    const budget = applyGoal(encounterBudget(party, 'normal'), 'door');
    expect(GOAL_SHAPE.door.crowd).toBe(true);
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      for (const theme of ['any', 'band', 'droids']) {
        const crowd = pickEnemies(budget, party, profiles, seed, { crowd: true, theme });
        const bodies = (crowd?.groups ?? []).reduce((total, group) => total + group.count, 0);
        expect(bodies, `зерно ${String(seed)}, тема ${theme}`).toBeGreaterThanOrEqual(CROWD_SIZE);
      }
      const duel = pickEnemies(budget, party, profiles, seed, { crowd: false, theme: 'band' });
      expect(duel?.groups.length, 'без мети «не пустити» ніхто нікого не змушує').toBeGreaterThan(0);
    }
  });

  it('живий стіл: майстер просить тему й мету, сервер віддає саме їх, журнал мовчить', async () => {
    const dir = scratch();
    server = await start(0, options(dir));
    const gm = await gmScreen(server.port);
    gm.send({ type: 'generate-encounter', difficulty: 'normal', seed: 5, theme: 'droids', goal: 'hold' });
    await until(() => gm.proposals().length === 1);
    const proposal = gm.proposals()[0] as EncounterProposal;
    expect(proposal.theme).toBe('droids');
    expect(proposal.goal).toBe('hold');
    expect(proposal.goalNote).toBe(GOAL_WIN.hold);
    for (const group of proposal.encounter?.groups ?? []) {
      expect(themesIn([group.key]), group.name).toContain('droids');
    }
    gm.send({ type: 'generate-encounter', difficulty: 'normal', seed: 5, theme: 'зелені чоловічки', goal: 'танцювати' });
    await until(() => gm.proposals().length === 2);
    const loose = gm.proposals()[1] as EncounterProposal;
    expect(loose.theme, 'невідому тему сервер не бере на віру').toBe('any');
    expect(loose.goal).toBe('destroy');
    expect(loose.encounter, 'бій усе одно пропонується').not.toBeNull();
  });

  it('на екрані майстра є і теми, і мети, словами рушія', () => {
    const html = renderToStaticMarkup(createElement(CombatBoard, {
      combat: { fighting: true, round: 1, order: [], turn: 0 } as never,
      start: () => undefined,
      roll: () => undefined,
      move: () => undefined,
      end: () => undefined,
      addEnemies: () => undefined,
      generate: () => undefined,
      proposal: null,
    } as never));
    expect(html).toContain('Згенерувати бій');
    for (const theme of THEMES) expect(html, theme.key).toContain(theme.uk);
    for (const goal of GOALS) expect(html, goal).toContain(GOAL_UK[goal]);
  });
});
