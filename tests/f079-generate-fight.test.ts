// Test for F-079. The button that proposes a fight.
//
// A proposal, never a change: the generator writes nothing into the log and puts
// nothing into the fight until the GM presses the button that queues it, which is the
// ordinary "add enemies" of F-055. What it must do is be arguable — every creature
// comes out of the bestiary with the book's own numbers, and it says why these ones.
import { describe, it, expect, afterEach } from 'vitest';
import WebSocket from 'ws';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { CombatState, EncounterProposal, FromServer } from '../packages/protocol/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import {
  partyProfile, encounterBudget, monsterProfile, pickEnemies, statedDamage, statedAttackBonus,
  DIFFICULTIES, DIFFICULTY_UK, MAX_OF_ONE_KIND, type EnemyProfile,
} from '../packages/engine/src/index.js';
import { start, type Options, type Server } from '../apps/server/src/index.js';
import { CombatBoard } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const compendium = loadCompendium({ root });
const sheets = computeSummaries(root, CHARACTERS);
const party = partyProfile(Object.values(sheets));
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

const scratch = (): string => mkdtempSync(join(tmpdir(), 'holotable-f079-'));
const options = (dir: string): Options => ({
  eventsDir: dir, charactersDir: CHARACTERS, repoDir: dir, stateDir: dir, sessionNumber: 1,
});

const until = async (check: () => boolean, ms = 10_000): Promise<void> => {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
  expect(check(), 'умова не настала вчасно').toBe(true);
};

async function screen(port: number, hello: object) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}`);
  const got: FromServer[] = [];
  socket.on('message', (b) => got.push(JSON.parse(b.toString('utf8')) as FromServer));
  await new Promise((resolve) => socket.on('open', resolve));
  socket.send(JSON.stringify({ type: 'hello', ...hello }));
  await until(() => got.some((m) => m.type === 'combat'));
  cleanup.push(() => socket.terminate());
  return {
    got,
    send: (message: object) => socket.send(JSON.stringify(message)),
    proposals: (): EncounterProposal[] => got.filter((m): m is EncounterProposal => m.type === 'encounter-proposal'),
    combat: (): CombatState | null => {
      const last = [...got].reverse().find((m) => m.type === 'combat');
      return last === undefined || last.type !== 'combat' ? null : last.combat;
    },
    refusals: (): string[] => got.flatMap((m) => (m.type === 'refused' ? [m.reason] : [])),
  };
}

describe('F-079 кнопка «Згенерувати бій»', () => {
  it('числа ворога читаються з бестіарію так, як їх надрукувала книга', () => {
    expect(statedDamage('Melee Weapon Attack: +9 to hit, reach 10 ft. Hit: 24 (4d8 + 6) kinetic damage.')).toBe(24);
    expect(statedAttackBonus('Melee Weapon Attack: +9 to hit, reach 10 ft.')).toBe(9);
    expect(statedAttackBonus('The acklay charges.'), 'не атака — не вигадуємо бонус').toBeNull();
    expect(statedDamage('no hit here')).toBe(0);
    // Most of the bestiary can fight; the rest has no attack and is left out.
    expect(profiles.length).toBeGreaterThan(200);
    const trooper = profiles.find((profile) => profile.key === 'trooper-headhunter');
    expect(trooper?.hitPoints).toBeGreaterThan(0);
    expect(trooper?.armorClass).toBeGreaterThan(0);
    expect(trooper?.damagePerRound).toBeGreaterThan(0);
  });

  it('пропозиція влучає в бюджет і пояснює себе', () => {
    for (const difficulty of DIFFICULTIES) {
      const budget = encounterBudget(party, difficulty);
      const pick = pickEnemies(budget, party, profiles, 7);
      expect(pick, difficulty).not.toBeNull();
      const encounter = pick as NonNullable<typeof pick>;
      // Within a third of the budget on both counts: closer than that is luck, further
      // is a fight that does not match the word on the button.
      expect(Math.abs(encounter.fit.hitPoints - 1), `${difficulty}: ХП`).toBeLessThan(0.34);
      expect(Math.abs(encounter.fit.damage - 1), `${difficulty}: шкода`).toBeLessThan(0.34);
      expect(encounter.why).toContain('раунд');
      expect(encounter.notes.join(' ')).toContain('бестіарію');
      for (const group of encounter.groups) {
        expect(group.count).toBeGreaterThan(0);
        expect(group.count).toBeLessThanOrEqual(MAX_OF_ONE_KIND);
        expect(compendium.get('monster', group.key), `${group.key} мусить бути в бестіарії`).toBeDefined();
      }
    }
  });

  it('важчий бій — більше ворога, ніж легший', () => {
    const warmup = pickEnemies(encounterBudget(party, 'warmup'), party, profiles, 3);
    const deadly = pickEnemies(encounterBudget(party, 'deadly'), party, profiles, 3);
    expect((deadly?.hitPoints ?? 0)).toBeGreaterThan(warmup?.hitPoints ?? 0);
  });

  it('те саме зерно — та сама пропозиція, інше зерно — інша ідея', () => {
    const budget = encounterBudget(party, 'normal');
    const a = pickEnemies(budget, party, profiles, 11);
    const b = pickEnemies(budget, party, profiles, 11);
    expect(a?.groups.map((g) => `${g.key}×${String(g.count)}`)).toEqual(b?.groups.map((g) => `${g.key}×${String(g.count)}`));
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed += 1) {
      const pick = pickEnemies(budget, party, profiles, seed);
      seen.add((pick?.groups ?? []).map((g) => g.key).join('+'));
    }
    expect(seen.size, '«ще раз» мусить давати іншу ідею, а не ту саму').toBeGreaterThan(1);
  });

  it('порожній бестіарій не вигадує ворога', () => {
    expect(pickEnemies(encounterBudget(party, 'normal'), party, [], 1)).toBeNull();
  });

  it('живий стіл: майстер просить — дістає пропозицію, гравець — відмову', async () => {
    const dir = scratch();
    server = await start(0, options(dir));
    const gm = await screen(server.port, { role: 'gm', id: 'gm-1' });
    const player = await screen(server.port, { role: 'player', id: 'p-1', character: 'alister' });

    gm.send({ type: 'generate-encounter', difficulty: 'hard', seed: 5 });
    await until(() => gm.proposals().length === 1);
    const proposal = gm.proposals()[0] as EncounterProposal;
    expect(proposal.difficulty).toBe('hard');
    expect(proposal.budget.rounds).toBe(4);
    expect(proposal.party.standing).toBe(5);
    expect(proposal.encounter?.groups.length).toBeGreaterThan(0);
    expect(proposal.party.explain.parts.length, 'пояснення по людях').toBe(5);

    player.send({ type: 'generate-encounter', difficulty: 'hard' });
    await until(() => player.refusals().length > 0);
    expect(player.refusals()[0]).toContain('майстер');
    expect(player.proposals(), 'гравцеві пропозиція не йде').toHaveLength(0);
    // A proposal changes nothing: no fight has started, and no event was written.
    expect(gm.combat()).toBeNull();
  });

  it('живий стіл: «у чергу» ставить саме тих, кого запропоновано', async () => {
    const dir = scratch();
    server = await start(0, options(dir));
    const gm = await screen(server.port, { role: 'gm', id: 'gm-1' });
    gm.send({ type: 'combat-start', characters: ['alister', 'anam-melekh'] });
    await until(() => gm.combat() !== null);
    gm.send({ type: 'generate-encounter', difficulty: 'normal', seed: 9 });
    await until(() => gm.proposals().length === 1);
    const encounter = (gm.proposals()[0] as EncounterProposal).encounter;
    expect(encounter).not.toBeNull();
    const groups = (encounter as NonNullable<typeof encounter>).groups;
    for (const group of groups) gm.send({ type: 'enemies-add', monster: group.key, count: group.count });
    const wanted = groups.reduce((sum, group) => sum + group.count, 0);
    await until(() => (gm.combat()?.order ?? []).filter((f) => f.kind === 'enemy').length === wanted);
    const foes = (gm.combat()?.order ?? []).filter((f) => f.kind === 'enemy');
    expect(foes).toHaveLength(wanted);
    // The queue shows a creature by its name; the proposal names it by its key.
    expect(new Set(foes.map((f) => String(f.monster).toLowerCase().replace(/[^a-z0-9]+/g, '-'))))
      .toEqual(new Set(groups.map((g) => g.key)));
  });

  it('невідома складність не валить сервер — береться «нормальний»', async () => {
    const dir = scratch();
    server = await start(0, options(dir));
    const gm = await screen(server.port, { role: 'gm', id: 'gm-1' });
    gm.send({ type: 'generate-encounter', difficulty: '__proto__' });
    await until(() => gm.proposals().length === 1);
    expect((gm.proposals()[0] as EncounterProposal).difficulty).toBe('normal');
  });

  it('на екрані майстра — чотири складності словами рушія і кнопка «У чергу»', () => {
    const added: { monster: string; count: number }[] = [];
    const proposal: EncounterProposal = {
      type: 'encounter-proposal',
      difficulty: 'normal',
      seed: 1,
      theme: 'any',
      goal: 'destroy',
      goalNote: 'Бій закінчується, коли падає останній ворог.',
      gaps: [],
      challenge: false,
      budget: { rounds: 3, enemyHitPoints: 72, enemyDamagePerRound: 16, hitPointsAtStake: 48, notes: ['бюджет'] },
      party: {
        standing: 5, hitPointsNow: 161, hitPointsMax: 161, damagePerRound: 24,
        armorClassAverage: 13.6, freshness: 1, explain: { total: 24, parts: [], notes: [] },
      },
      encounter: {
        groups: [{ key: 'navy-pilot', name: 'Navy Pilot', count: 7, hitPointsEach: 9, armorClass: 12, challenge: '1/8', damagePerRoundEach: 2.3 }],
        hitPoints: 63, damagePerRound: 16.1, fit: { hitPoints: 0.88, damage: 1.01 },
        why: 'Navy Pilot ×7: партія зжує їх приблизно за 2.6 раунд(и)', notes: ['з бестіарію'],
      },
    };
    const html = renderToStaticMarkup(createElement(CombatBoard, {
      combat: { fighting: true, round: 1, order: [], turn: 0 } as unknown as CombatState,
      start: () => undefined,
      roll: () => undefined,
      move: () => undefined,
      end: () => undefined,
      addEnemies: (monster: string, count: number) => added.push({ monster, count }),
      generate: () => undefined,
      proposal,
    }));
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    for (const difficulty of DIFFICULTIES) {
      // The screen's words are the engine's words, whatever the case.
      expect(text.toLowerCase(), difficulty).toContain(DIFFICULTY_UK[difficulty].toLowerCase());
    }
    expect(text).toContain('Navy Pilot');
    expect(text).toContain('CR 1/8');
    expect(text).toContain('партія зжує їх');
    expect(text).toContain('У чергу');
    expect(text).toContain('Ще раз');
  });
});
