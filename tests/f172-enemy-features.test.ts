// Test for F-172. A creature in a fight is more than its attacks.
//
// The owner's note after the first real game: "in the fight I added a destroyer droid but
// on the combat tab I only saw its one blaster cannon and none of its other features".
//
// He was reading the screen correctly. One line in the combat tracker kept `behaviors`
// whose `attackType` was set and not 'none', and a destroyer droid has six behaviours of
// which exactly one is an attack. The shield, the ball form, the multiattack and the rest
// never left the server — and neither did the resistances, the condition immunities or
// the senses, which the bestiary also holds and `EnemyInfo` never carried.
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { CombatState, Fighter } from '../packages/protocol/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { monsterNotes } from '../packages/engine/src/monsters.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { CombatTracker } from '../apps/server/src/combat.js';
import { Log } from '../apps/server/src/log.js';
import { CombatBoard } from '../apps/web/src/App.js';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const compendium = loadCompendium({ root });
const summaries = computeSummaries(root, CHARACTERS);

/** A fight with one creature of the bestiary in it, as the GM's screen receives it. */
function withEnemy(key: string): { state: CombatState; enemy: Fighter } {
  const log = new Log(mkdtempSync(join(tmpdir(), 'holotable-f172-')), 1);
  const tracker = new CombatTracker(log, summaries, () => ({}), compendium);
  tracker.start({ kind: 'gm', id: 'gm' }, ['sandra-vong']);
  const added = tracker.addEnemies({ kind: 'gm', id: 'gm' }, key, 1);
  expect(typeof added, `істоту ${key} додано в бій`).not.toBe('string');
  const state = tracker.view() as CombatState;
  const enemy = state.order.find((f) => f.kind === 'enemy');
  expect(enemy, `істота ${key} стала в чергу`).toBeDefined();
  return { state, enemy: enemy as Fighter };
}

const noop = (): undefined => undefined;
const board = (combat: CombatState): string => renderToStaticMarkup(createElement(CombatBoard, {
  combat, start: noop, roll: noop, move: noop, end: noop, addEnemies: noop, damageEnemy: noop, removeEnemy: noop,
}));

describe('F-172 · особливості НПС у бою, не лише атаки', () => {
  it('усі шість особливостей дроїда-руйнівника доходять до екрана', () => {
    const { enemy } = withEnemy('destroyer-droid');
    const info = enemy.enemy;
    expect(info, 'ворог несе свої дані').toBeDefined();
    const attacks = (info?.attacks ?? []).map((a) => a.name);
    const features = (info?.features ?? []).map((f) => f.name);
    expect(attacks, 'атака лишилась атакою').toEqual(['Blaster Cannons']);
    expect(features.sort(), 'решта пʼять більше не губиться')
      .toEqual(['Ball Form', 'Blaster Volley', 'Circuitry', 'Deflector Shield', 'Multiattack']);
    // The book's own text travels with each one, for the tip.
    expect((info?.features ?? []).every((f) => typeof f.text === 'string')).toBe(true);
    expect((info?.features ?? []).find((f) => f.name === 'Deflector Shield')?.text).not.toBe('');
  });

  it('чим його бити: спротиви, уразливості, імунітети й чуття', () => {
    const { enemy } = withEnemy('destroyer-droid');
    const notes = Object.fromEntries((enemy.enemy?.notes ?? []).map((n) => [n.label, n.value]));
    expect(notes['спротив']).toBe('necrotic, poison, psychic');
    expect(notes['уразливість']).toBe('ion');
    expect(notes['імунітет до умов']).toBe('poison, disease');
    expect(notes['чуття']).toContain('darkvision 60 ft.');
    expect(notes['навички']).toBe('Perception +5');
    expect(notes['мови']).toContain('Binary');
  });

  it('на картці атаки й риси стоять окремо, і видно, чим бити', () => {
    const { state } = withEnemy('destroyer-droid');
    const html = board(state);
    expect(html).toContain('Атаки:');
    expect(html).toContain('Особливості:');
    expect(html.indexOf('Атаки:'), 'атаки перші, риси під ними').toBeLessThan(html.indexOf('Особливості:'));
    for (const name of ['Blaster Cannons', 'Deflector Shield', 'Ball Form', 'Multiattack']) {
      expect(html, `на картці бракує «${name}»`).toContain(name);
    }
    expect(html).toContain('спротив');
    expect(html).toContain('necrotic, poison, psychic');
    expect(html).toContain('уразливість');
  });

  it('істота без особливостей малюється без порожніх блоків', () => {
    // A document the bestiary says almost nothing about: no lines, not empty ones.
    expect(monsterNotes({ type: 'monster' as const, key: 'bare', name: 'Bare' })).toEqual([]);
    expect(monsterNotes(undefined)).toEqual([]);
    const bare = {
      type: 'monster' as const, key: 'half', name: 'Half',
      damageResistances: { types: ['ion'] }, senses: [], languages: ['Binary'],
    };
    expect(monsterNotes(bare)).toEqual([
      { label: 'спротив', value: 'ion' },
      { label: 'мови', value: 'Binary' },
    ]);
    // Thirty-two creatures of the archive have features and no attack at all: their card
    // shows the features row and no attacks row, instead of an empty one.
    const { state, enemy } = withEnemy('ax-108-sentry-gun');
    expect(enemy.enemy?.attacks ?? [], 'у цієї істоти атак у бестіарії немає').toEqual([]);
    expect((enemy.enemy?.features ?? []).length, 'а риси є').toBeGreaterThan(0);
    const html = board(state);
    expect(html).toContain('Особливості:');
    expect(html, 'порожнього рядка атак немає').not.toContain('Атаки:');
  });
});
