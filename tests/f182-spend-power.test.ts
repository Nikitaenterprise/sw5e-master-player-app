// Test for F-182. A power costs one press, not four.
//
// From the log of the first real game, read back on 14.12: Alister's power costs two
// points, and the app knew it — the turn list printed the price. Paying it took four
// presses of "+1" in five seconds, a reset by the GM seven seconds later, and two more
// presses. Sixteen seconds and a correction from the GM, to write down one power. That
// is why at the table it is faster to say it out loud.
//
// The second half of the same note: a power used on somebody is one deed with two sides,
// and the sides were written by two people on two screens. When Alister healed Sandra,
// the GM put her hit points back on his own card and Alister's points never moved — the
// log kept "Sandra got 9 hit points back" with no word of who did it or with what.
//
// What the app still does NOT do is count the healing (ADR 0007). It holds both sides of
// the deed in one line, and the GM says how much.
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import {
  poolLeft, spendFor, POOL_FIELD,
  type CharacterState, type SheetSummary, type TurnAction,
} from '../packages/protocol/src/index.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { ActionsPanel, SpendAction } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const summaries = computeSummaries(root, CHARACTERS);
const alister = summaries['alister'] as SheetSummary;

/** One of the character's own powers, by what it costs. */
function powerCosting(sheet: SheetSummary, points: number): TurnAction {
  const found = (sheet.turnActions ?? []).find((x) => x.kind === 'power' && x.cost?.points === points);
  if (found === undefined) throw new Error(`у листі немає сили за ${String(points)} поінтів`);
  return found;
}

describe('F-182 · витратити силу — одним натисканням, а не чотирма', () => {
  it('ціна сили — число в листі, а не лише слова', () => {
    const powers = (alister.turnActions ?? []).filter((x) => x.kind === 'power');
    expect(powers.length, 'у Алістера є сили').toBeGreaterThan(0);
    expect(powers.every((x) => x.cost !== undefined), 'у кожної є ціна').toBe(true);
    // The books: a power of level N costs N + 1 points, an at-will power costs nothing.
    for (const power of powers) {
      const level = Number(/рівень (\d+)/.exec(power.detail)?.[1] ?? '-1');
      expect(power.cost?.points, `${power.name}: рівень ${String(level)}`).toBe(level === 0 ? 0 : level + 1);
      expect(power.cost?.pool).toBe('force');
    }
    const maneuvers = (alister.turnActions ?? []).filter((x) => x.kind === 'maneuver');
    for (const m of maneuvers) expect(m.cost?.pool).toBe('superiority');
  });

  it('натискання списує рівно ціну, і в журналі стоїть назва', () => {
    const power = powerCosting(alister, 2);
    const done = spendFor(power, alister, {});
    expect(typeof done, 'сила застосувалась').not.toBe('string');
    if (typeof done === 'string') return;
    expect(done.changes[POOL_FIELD.force]).toBe(2);
    expect(done.base[POOL_FIELD.force], 'базис — те, що було на екрані').toBe(0);
    expect(done.note).toContain(power.name);
    expect(done.note).toContain('−2 поінти Сили');
    // Pressed again on top of the first: the pool keeps counting up, not resetting.
    const again = spendFor(power, alister, { forcePointsUsed: 2 });
    expect(typeof again === 'object' && again.changes[POOL_FIELD.force]).toBe(4);
  });

  it('сила на когось — один рядок із тим, хто, чим і на кого', () => {
    const power = powerCosting(alister, 2);
    const done = spendFor(power, alister, {}, 'Сандра Вонг');
    expect(typeof done === 'object' && done.note).toContain('на Сандра Вонг');
    expect(typeof done === 'object' && done.note).toContain(power.name);
    // And the app counts no healing of its own: only the pool moved (ADR 0007).
    expect(typeof done === 'object' && Object.keys(done.changes)).toEqual([POOL_FIELD.force]);
  });

  it('не вистачає поінтів — сказано словами, а не мовчазна відмова', () => {
    const power = powerCosting(alister, 2);
    const max = alister.forcePoints?.max ?? 0;
    expect(max, 'у Алістера є пул Сили').toBeGreaterThan(0);
    const empty = { forcePointsUsed: max };
    expect(poolLeft(alister, 'force', empty)).toBe(0);
    const refused = spendFor(power, alister, empty);
    expect(typeof refused).toBe('string');
    expect(String(refused)).toContain('не вистачає');
    expect(String(refused)).toContain('лишилось 0');
  });

  it('сила за 0 поінтів нічого не списує, але слід лишає', () => {
    const atWill = (alister.turnActions ?? []).find((x) => x.kind === 'power' && x.cost?.points === 0);
    if (atWill === undefined) return;
    const done = spendFor(atWill, alister, { forcePointsUsed: 3 });
    expect(typeof done === 'object' && done.changes[POOL_FIELD.force], 'пул не рушив').toBe(3);
    expect(typeof done === 'object' && done.note).toContain('без витрат');
  });

  it('на листі поза боєм сили видно, і в кожної є кнопка', () => {
    const html = renderToStaticMarkup(createElement(ActionsPanel, {
      sheet: alister, state: {}, party: ['sandra-vong'], use: () => undefined,
    }));
    expect(html).toContain('Сили й маневри');
    expect(html).toContain('застосувати');
    expect(html).toContain('на Сандра Вонг');
    // Weapons stay in their own panel: this one is what a power costs.
    for (const w of alister.attacks) expect(html).not.toContain(`>${w.name}<`);
  });

  it('кнопка без поінтів не натискається', () => {
    const power = powerCosting(alister, 2);
    const html = renderToStaticMarkup(createElement(SpendAction, {
      action: power, sheet: alister, state: { forcePointsUsed: alister.forcePoints?.max ?? 0 },
      party: [], spend: () => undefined,
    }));
    expect(html).toContain('disabled');
    expect(html).toContain('лишилось 0');
  });
});
