// How many times a feature can be used before a rest (F-174).
//
// The books write this two ways, and the engine reads both rather than holding numbers
// of its own:
//
// 1. **In the class table.** The Berserker's table has a "Rages" column: 2 at level 1,
//    3 at level 3, 4 at level 6. The table is in the compendium, so the count comes from
//    there, and a feature is tied to its column by the one hand-written line below.
// 2. **In the feature's own text.** Most features say it in a sentence of their own:
//    "You can use this feature twice. You gain an additional use at 5th, 9th, 13th, and
//    17th level. You regain all expended uses when you finish a long rest." That formula
//    is the same across the books, so it is parsed — the words, the levels and the rest
//    all come from the text in front of us.
//
// What is NOT here: guessing. A feature whose text says nothing about uses gets no
// counter at all, and the player reads the text instead.
import type { Compendium } from '../../compendium/src/index.js';
import type { ComputedSheet } from './index.js';

export type Recharge = 'long-rest' | 'short-rest';

export interface FeatureLimit {
  /** How many uses the character has at this level. */
  total: number;
  /** Which rest gives them back, as the feature's own text says. */
  recharge: Recharge;
}

/**
 * Features counted by a column of the class table, and the column's label. One line per
 * feature, read from the book — the same deal as the effects table in featureEffects.ts.
 */
const TABLE_COLUMN: { className: string; feature: string; label: string; recharge: Recharge }[] = [
  // Berserker: "You can enter a rage a number of times shown for your berserker level in
  // the Rages column... When you finish a long rest, you regain all expended uses."
  { className: 'Berserker', feature: 'Rage', label: 'Rages', recharge: 'long-rest' },
];

const WORD_COUNT: Record<string, number> = { once: 1, twice: 2, thrice: 3 };
const NUMBER_WORD: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

/**
 * The limit a feature's own text declares, or null when it declares none.
 *
 * Only the book's standard formula is read: how many uses, which levels add one, and
 * which rest gives them back. Anything else returns null on purpose — a counter the app
 * invents is worse at the table than no counter at all.
 */
export function limitFromText(text: string, level: number): FeatureLimit | null {
  const flat = text.replace(/\s+/g, ' ');
  // "You can use this feature twice" / "...three times" / "...4 times".
  const howMany = /\byou can use (?:this feature|it) (once|twice|thrice|a number|(\d+|one|two|three|four|five|six|seven|eight|nine|ten) times?)\b/i.exec(flat);
  if (howMany === null) return null;
  const word = (howMany[1] ?? '').toLowerCase();
  // "a number of times equal to..." is not a plain count — the engine does not guess it.
  if (word.startsWith('a number')) return null;
  const counted = (howMany[2] ?? '').toLowerCase();
  const base = WORD_COUNT[word] ?? NUMBER_WORD[counted] ?? Number(counted);
  if (!Number.isInteger(base) || base <= 0) return null;
  // "You gain an additional use at 5th, 9th, 13th, and 17th level."
  let total = base;
  const extra = /\byou gain an additional use at ([^.]*?)\blevel\b/i.exec(flat);
  if (extra !== null) {
    for (const at of (extra[1] ?? '').matchAll(/(\d+)(?:st|nd|rd|th)/g)) {
      if (level >= Number(at[1])) total += 1;
    }
  }
  // "You regain all expended uses when you finish a long rest" — or a short one.
  const regain = /\bregain[^.]*\b(short|long) rest\b/i.exec(flat);
  const recharge: Recharge = (regain?.[1] ?? '').toLowerCase() === 'short' ? 'short-rest' : 'long-rest';
  return { total, recharge };
}

/** The limit a class table gives this feature, or null when no line here names it. */
export function limitFromTable(
  sheet: ComputedSheet,
  compendium: Compendium,
  feature: string,
): FeatureLimit | null {
  const line = TABLE_COLUMN.find((c) => c.feature === feature);
  if (line === undefined) return null;
  const cls = sheet.classes.find((c) => c.name === line.className);
  if (cls === undefined) return null;
  const doc = compendium.get('class', line.className.toLowerCase());
  const progression = doc?.['progression'];
  if (!Array.isArray(progression)) return null;
  const row = progression.find((r) => (r as { level?: number }).level === cls.levels) as
    { entries?: { label?: string; value?: string }[] } | undefined;
  const value = row?.entries?.find((e) => e.label === line.label)?.value;
  const total = Number(value);
  if (!Number.isInteger(total) || total <= 0) return null;
  return { total, recharge: line.recharge };
}
