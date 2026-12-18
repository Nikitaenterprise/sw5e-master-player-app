// Whether a character's file can be trusted (F-194).
//
// The sheet comes from outside: an export from sw5e.com, sometimes copied as text with
// the quotes turned into « » (docs/ПАСТКИ-ДАНИХ.md, 11), sometimes edited by hand. It used
// to be taken on faith — `JSON.parse(…) as RawCharacter` — and one spoiled file stopped
// the whole server, so five people had no application because of one of them.
//
// Only what the engine really stands on is asked for here. An unknown field, a missing
// optional one or a strange value that breaks nothing is the sheet's own business: the
// format belongs to sw5e.com (ADR 0001), and a check stricter than the format would turn
// good sheets away. A test spoils every field of the real sheets one by one and holds
// this list to exactly that: whatever passes here, the engine computes.
import type { AbilityName } from './rawCharacter.js';

/** Looks at one value and says what is wrong with it, naming the place in the file. */
export type Check = (value: unknown, where: string, problems: string[]) => void;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const text: Check = (value, where, problems) => {
  if (typeof value !== 'string') problems.push(`«${where}» мусить бути текстом`);
};

export const named: Check = (value, where, problems) => {
  if (typeof value !== 'string' || value.trim() === '') problems.push(`«${where}» порожнє або не текст`);
};

export const number: Check = (value, where, problems) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) problems.push(`«${where}» мусить бути числом`);
};

export const whole = (from: number, to: number): Check => (value, where, problems) => {
  if (!Number.isInteger(value) || (value as number) < from || (value as number) > to) {
    problems.push(`«${where}» мусить бути цілим числом від ${String(from)} до ${String(to)}`);
  }
};

export const listOf = (check: Check): Check => (value, where, problems) => {
  if (!Array.isArray(value)) {
    problems.push(`«${where}» мусить бути списком`);
    return;
  }
  value.forEach((one, i) => check(one, `${where}[${String(i)}]`, problems));
};

/** Checks that look at `null` too, instead of taking it for an absent field. */
const seesNull = new Set<Check>();

/** An optional field the engine looks inside, so that `null` there is not "unset" but a fall. */
export const solid = (check: Check): Check => {
  const own: Check = (value, where, problems) => check(value, where, problems);
  seesNull.add(own);
  return own;
};

/**
 * An object with the fields it must have, and those it may have — checked when present.
 * `null` in a field it may have is sw5e.com's way to say "unset", so it counts as absent —
 * except where the engine looks inside (`solid`).
 */
export const shape = (must: Record<string, Check>, may: Record<string, Check> = {}): Check => (value, where, problems) => {
  if (!isObject(value)) {
    problems.push(where === '' ? 'файл мусить бути обʼєктом JSON' : `«${where}» мусить бути обʼєктом`);
    return;
  }
  const inside = (key: string): string => (where === '' ? key : `${where}.${key}`);
  for (const [key, check] of Object.entries(must)) {
    if (value[key] === undefined) problems.push(`немає «${inside(key)}»`);
    else check(value[key], inside(key), problems);
  }
  for (const [key, check] of Object.entries(may)) {
    const there = value[key];
    if (there !== undefined && (there !== null || seesNull.has(check))) check(there, inside(key), problems);
  }
};

/** A hand edit, `{ "bonus": 1, "override": null }`. */
const tweak = solid((value, where, problems) => {
  if (!isObject(value)) problems.push(`«${where}» мусить бути обʼєктом із bonus чи override`);
});

const ABILITIES: readonly AbilityName[] = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];
const names = listOf(text);
const anything = shape({});
const itemTweaks = solid(shape({}, { toHit: tweak, damage: tweak }));

const character = shape({
  name: named,
  species: shape({ name: text }, { abilityScoreImprovement: anything }),
  classes: listOf(shape({ name: text, levels: whole(1, 20) }, {
    archetype: shape({ name: text }, { forcePowers: names, techPowers: names }),
    hitPoints: listOf(number),
    abilityScoreImprovements: listOf(shape({ type: text }, {
      name: solid(text),
      abilitiesIncreased: listOf(shape({ name: text, value: number })),
    })),
    maneuvers: names,
    forcePowers: names,
    techPowers: names,
  })),
  baseAbilityScores: shape(Object.fromEntries(ABILITIES.map((a) => [a, number]))),
  background: shape({ name: text }, { feat: shape({ name: text }) }),
  equipment: listOf(shape({ name: text }, { tweaks: itemTweaks })),
  settings: anything,
  currentStats: shape({}, {
    hitPointsLost: number,
    temporaryHitPoints: number,
    techPointsUsed: number,
    forcePointsUsed: number,
    superiorityDiceUsed: number,
    exhaustion: number,
    unspentLevels: number,
    conditions: names,
    hitDiceUsed: anything,
    featuresTimesUsed: anything,
  }),
}, {
  characteristics: anything,
  customEquipment: listOf(shape({ name: text }, { tweaks: itemTweaks })),
  customFeatures: listOf(shape({ name: text, content: text })),
  customFeats: names,
  customForcePowers: names,
  customTechPowers: names,
  customLanguages: names,
  customProficiencies: listOf(shape({ name: text, type: text })),
  tweaks: shape({}, {
    armorClass: tweak,
    hitPoints: shape({}, { maximum: tweak }),
    abilityScores: shape({}, Object.fromEntries(ABILITIES.map((a) => [a, shape({}, { score: tweak })]))),
  }),
  holotable: anything,
});

/** What is wrong with a character's file, in words; an empty list means it is sound. */
export function checkRawCharacter(data: unknown): string[] {
  const problems: string[] = [];
  character(data, '', problems);
  return problems;
}
