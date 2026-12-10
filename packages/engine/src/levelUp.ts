// Levels (F-134): what the next level of a class gives, and which choices a character
// still has not made.
//
// Both answers come out of the compendium and the raw sheet; nothing is invented. The
// class's `progression` is the book's level table (features, proficiency bonus, and the
// columns: powers known, points, maneuvers, dice). Archetype features are separate
// documents whose key ends with the level they are gained at.
//
// A gap is a choice the sheet never recorded: a level gained but not put into a class, an
// ability increase "of your choice" with no choice in it, a 4th-level improvement left
// empty, a hit point roll missing, a class past 3rd level with no archetype. The engine
// does not guess any of them; it names them, so a person can make them.
import type { RawCharacter } from '../../schema/src/rawCharacter.js';
import type { Compendium, CompendiumDoc } from '../../compendium/src/index.js';
import type { PendingChoice } from './index.js';

/** Every class in SW5e takes its archetype at 3rd level (PHB, each class's table). */
export const ARCHETYPE_LEVEL = 3;
const IMPROVEMENT = 'Ability Score Improvement';

interface ProgressionRow {
  level: number;
  proficiencyBonus: number;
  features?: string[];
  entries?: { label: string; value: string }[];
}

interface ClassDoc {
  name: string;
  hitPoints?: { dieFaces?: number; atHigherLevelsAverage?: number };
  progression?: ProgressionRow[];
  archetypeLabel?: string;
}

/** What one more level of a class gives, by the book. */
export interface LevelGain {
  className: string;
  /** The class level it would become. */
  level: number;
  /** The character's level across all classes after it. */
  totalLevel: number;
  proficiencyBonus: { from: number; to: number };
  /** New features of the class and of the archetype, by name; `again` — one already had, growing. */
  features: { name: string; from: string; again?: boolean }[];
  /** An ability score improvement — two +1, or a feat instead. */
  improvement: boolean;
  /** The archetype is chosen at this level. */
  archetype: boolean;
  /** Columns of the class table that change: "Force Powers Known 13 → 15". */
  changes: { label: string; from: string; to: string }[];
  /** The hit die: roll it, or take the average, and add the Constitution modifier. */
  hitDie: { faces: number; average: number } | null;
}

export type ChoiceGapKind = 'unspent-level' | 'ability-choice' | 'improvement' | 'hit-points' | 'archetype';

/** A choice the sheet never recorded, in the words the GM reads. */
export interface ChoiceGap {
  kind: ChoiceGapKind;
  /** What is missing. */
  text: string;
  /** What exactly has to be chosen. */
  choose: string;
  /** The options, where the book names them. */
  options?: string[];
  /**
   * How the GM's screen can write this choice into the sheet (F-135), when the app knows
   * the field it belongs in: the abilities to pick from, by their sheet names.
   */
  write?: { kind: 'species-ability'; abilities: string[] };
}

const ABILITY_UK: Record<string, string> = {
  Strength: 'Сила', Dexterity: 'Спритність', Constitution: 'Статура',
  Intelligence: 'Інтелект', Wisdom: 'Мудрість', Charisma: 'Харизма',
};

/** The level a class or archetype feature is gained at, from the end of its key. */
function levelOf(doc: CompendiumDoc): number {
  return Number(/-(\d+)$/.exec(doc.key)?.[1] ?? 1);
}

function classDoc(compendium: Compendium, name: string): ClassDoc | undefined {
  return compendium.get('class', name) as ClassDoc | undefined;
}

function row(cls: ClassDoc, level: number): ProgressionRow | undefined {
  return cls.progression?.find((r) => r.level === level);
}

/** The improvements a class has handed out up to `level`: 4th, 8th, … and any extra ones. */
function improvementsUpTo(cls: ClassDoc, level: number): number {
  return (cls.progression ?? []).filter((r) => r.level <= level && (r.features ?? []).includes(IMPROVEMENT)).length;
}

const total = (raw: RawCharacter): number => raw.classes.reduce((sum, c) => sum + c.levels, 0);

/** The book's proficiency bonus by character level: +2 at 1st, one more every four levels. */
export const proficiencyAt = (level: number): number => 2 + Math.floor((Math.max(1, level) - 1) / 4);

/**
 * What the next level of the character's class `index` gives. Null when the class is not
 * in the compendium, or is already at 20th.
 */
export function nextLevel(raw: RawCharacter, compendium: Compendium, index = 0): LevelGain | null {
  const current = raw.classes[index];
  if (current === undefined) return null;
  const cls = classDoc(compendium, current.name);
  if (cls === undefined) return null;
  const level = current.levels + 1;
  const now = row(cls, current.levels);
  const next = row(cls, level);
  if (next === undefined) return null;
  const archetypeName = current.archetype?.name;
  const ofArchetype = archetypeName === undefined ? [] : compendium.all('feature')
    .filter((doc) => doc['grantedBy'] === 'archetype' && doc['grantedByName'] === archetypeName);
  // A feature that grows at several levels has a document per level; the later ones are
  // the same feature getting stronger, not a new one.
  const archetypeFeatures = ofArchetype
    .filter((doc) => levelOf(doc) === level)
    .map((doc) => ({
      name: doc.name,
      from: archetypeName as string,
      ...(ofArchetype.some((d) => d.name === doc.name && levelOf(d) < level) ? { again: true } : {}),
    }));
  const before = new Map((now?.entries ?? []).map((e) => [e.label, e.value]));
  const totalNow = total(raw);
  return {
    className: current.name,
    level,
    totalLevel: totalNow + 1,
    proficiencyBonus: { from: proficiencyAt(totalNow), to: proficiencyAt(totalNow + 1) },
    features: [
      ...(next.features ?? []).filter((f) => f !== IMPROVEMENT).map((name) => ({ name, from: current.name })),
      ...archetypeFeatures,
    ],
    improvement: (next.features ?? []).includes(IMPROVEMENT),
    archetype: level === ARCHETYPE_LEVEL && archetypeName === undefined,
    changes: (next.entries ?? [])
      .filter((e) => before.get(e.label) !== e.value)
      .map((e) => ({ label: e.label, from: before.get(e.label) ?? '—', to: e.value })),
    hitDie: cls.hitPoints?.dieFaces === undefined
      ? null
      : { faces: cls.hitPoints.dieFaces, average: cls.hitPoints.atHigherLevelsAverage ?? Math.floor(cls.hitPoints.dieFaces / 2) + 1 },
  };
}

/** The ability names of a pending choice, in Ukrainian with the English in brackets. */
const optionsOf = (choice: PendingChoice): string[] =>
  choice.options === 'any'
    ? Object.entries(ABILITY_UK).map(([en, uk]) => `${uk} (${en})`)
    : choice.options.map((a) => `${ABILITY_UK[a] ?? a} (${a})`);

/**
 * The choices this character still has to make. `pending` is what the engine's ability
 * step could not place (`ComputedSheet.pendingChoices`): an increase "of your choice".
 */
export function choiceGaps(raw: RawCharacter, compendium: Compendium, pending: PendingChoice[]): ChoiceGap[] {
  const gaps: ChoiceGap[] = [];

  const unspent = raw.currentStats.unspentLevels ?? 0;
  if (unspent > 0) {
    gaps.push({
      kind: 'unspent-level',
      text: unspent === 1 ? 'нерозподілений рівень' : `нерозподілених рівнів: ${unspent}`,
      choose: 'у якому класі підняти рівень — у своєму чи взяти новий',
      options: raw.classes.map((c) => c.name),
    });
  }

  for (const choice of pending) {
    // A species' choice between named abilities has its own field in the sw5e.com sheet;
    // a feat's does not, and a free choice of any ability is a bigger screen (F-136).
    const writable = choice.origin === 'species' && choice.options !== 'any';
    gaps.push({
      kind: 'ability-choice',
      text: `не вибрано приріст: ${choice.source}`,
      choose: `куди піде +${choice.amount}`,
      options: optionsOf(choice),
      ...(writable ? { write: { kind: 'species-ability' as const, abilities: choice.options as string[] } } : {}),
    });
  }

  raw.classes.forEach((current, index) => {
    const cls = classDoc(compendium, current.name);
    if (cls === undefined) return;
    const owed = improvementsUpTo(cls, current.levels);
    const made = (current.abilityScoreImprovements ?? []).length;
    if (made < owed) {
      gaps.push({
        kind: 'improvement',
        text: `${current.name}: не вибрано приріст характеристик (${owed - made} з ${owed})`,
        choose: 'дві характеристики по +1 (або одна +2) — чи риса замість них',
      });
    }
    // The first class's first level is the maximum of the die; every other level is a roll.
    const rolls = index === 0 ? current.levels - 1 : current.levels;
    const have = (current.hitPoints ?? []).length;
    if (have < rolls) {
      gaps.push({
        kind: 'hit-points',
        text: `${current.name}: бракує кидків ХП — ${rolls - have} з ${rolls}`,
        choose: `кинути d${cls.hitPoints?.dieFaces ?? '?'} за кожен рівень (або взяти середнє ${cls.hitPoints?.atHigherLevelsAverage ?? '?'})`,
      });
    }
    if (current.levels >= ARCHETYPE_LEVEL && current.archetype?.name === undefined) {
      gaps.push({
        kind: 'archetype',
        text: `${current.name}: не вибрано архетип`,
        choose: cls.archetypeLabel === undefined ? 'архетип класу' : `один із «${cls.archetypeLabel}»`,
        options: compendium.all('archetype').filter((a) => a['className'] === current.name).map((a) => a.name),
      });
    }
  });

  return gaps;
}
