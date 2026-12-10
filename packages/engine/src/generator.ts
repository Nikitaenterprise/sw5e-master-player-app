// Picking the enemies that fit the budget (F-079).
//
// The budget (F-078) says how much enemy a fight should hold and how hard it should
// hit. This turns that into creatures from the bestiary — and, just as importantly,
// into a sentence saying why these ones. A GM who cannot see why will not trust the
// button, and a button nobody trusts is worse than no button.
//
// Nothing is invented: every creature here is a document in the archive, with the hit
// points, armour and damage the book prints. Nothing is rolled either (ADR 0007) — the
// same table and the same seed give the same proposal, which is what makes it testable
// and what makes the "again" button mean another idea, not another dice throw.
import type { CompendiumDoc } from '../../compendium/src/index.js';
import {
  hitChance, GAP_UK, type EncounterBudget, type PartyProfile, type PartyGaps,
} from './encounter.js';

/** The most of one kind the table can keep track of; beyond this a fight stops being fun. */
export const MAX_OF_ONE_KIND = 8;

/**
 * Who shows up (F-080). The archive has no environment field, so a theme is read from
 * what it does have: the creature type and the name the book gives it. Two themes share
 * the humanoid type, so the garrison takes the words the Imperial side uses and the band
 * takes every other humanoid — together they cover the type, and nobody falls through.
 */
export interface Theme {
  key: string;
  uk: string;
  /** Matched against the creature type as a substring: "swarm of tiny beasts" is a beast. */
  types: string[];
  /** When set, the name must match one of these. */
  words?: RegExp[];
  /** When set, a name matching one of these belongs to another theme. */
  not?: RegExp[];
}

const GARRISON_WORDS = [
  /trooper/i, /navy/i, /officer/i, /imperial/i, /\bisb\b/i, /inquisitor/i,
  /senate/i, /admiral/i, /emperor/i, /purge/i, /death/i,
];

export const THEMES: Theme[] = [
  { key: 'garrison', uk: 'Гарнізон і флот', types: ['humanoid', 'human'], words: GARRISON_WORDS },
  { key: 'band', uk: 'Банда й найманці', types: ['humanoid', 'human'], not: GARRISON_WORDS },
  { key: 'beasts', uk: 'Звірі', types: ['beast', 'plant', 'tree'] },
  { key: 'droids', uk: 'Дроїди й машини', types: ['droid', 'construct'] },
  { key: 'dark', uk: 'Темна сторона', types: ['undead', 'aberration', 'elemental'] },
];

const matchesTheme = (theme: Theme, types: string[], name: string): boolean => {
  if (!types.some((type) => theme.types.some((wanted) => type.includes(wanted)))) return false;
  if (theme.words !== undefined && !theme.words.some((word) => word.test(name))) return false;
  if (theme.not !== undefined && theme.not.some((word) => word.test(name))) return false;
  return true;
};

/** Every theme this creature can stand in. A creature with none is still a creature. */
export function themesOf(types: string[], name: string): string[] {
  return THEMES.filter((theme) => matchesTheme(theme, types, name)).map((theme) => theme.key);
}

export interface EnemyProfile {
  key: string;
  name: string;
  /** The book's average hit points. */
  hitPoints: number;
  armorClass: number;
  /** As the bestiary writes it: "1/2", "5". */
  challenge: string;
  /** Damage that lands on this party in a round, by the book's own averages. */
  damagePerRound: number;
  /** Which themes this one can show up in (F-080). */
  themes: string[];
  /** Fights from out of reach: flies and has no walk speed, or shoots and never strikes (F-081). */
  staysAway: boolean;
  /** The hard conditions this one can land, the kind that ends a party that cannot cure (F-081). */
  imposes: string[];
}

/** "Hit: 24 (4d8 + 6) kinetic damage" → 24; the book already did the averaging. */
export function statedDamage(description: string): number {
  const found = /Hit:\s*(\d+)/i.exec(description);
  return found === null ? 0 : Number(found[1]);
}

/** "Melee Weapon Attack: +9 to hit" → 9. */
export function statedAttackBonus(description: string): number | null {
  const found = /([+-]\d+)\s*to hit/i.exec(description);
  return found === null ? null : Number(found[1]);
}

/**
 * The conditions a party without a cure cannot wait out: one failed save and the
 * character is a spectator. Poisoned or frightened passes; stunned does not.
 */
export const HARD_CONDITIONS: Record<string, string> = {
  stunned: 'приголомшення',
  paralyzed: 'параліч',
  petrified: 'скам\'яніння',
  incapacitated: 'недієздатність',
  unconscious: 'непритомність',
};

/** What this creature can land on a character, out of the hard list. */
export function imposedConditions(actions: string[]): string[] {
  const found = new Set<string>();
  for (const text of actions) {
    for (const word of Object.keys(HARD_CONDITIONS)) {
      if (new RegExp(`\\b${word}\\b`, 'i').test(text)) found.add(word);
    }
  }
  return [...found];
}

/**
 * One creature of the bestiary, as the generator needs it. Returns null for a document
 * that cannot fight — no hit points, or no action that deals damage.
 */
export function monsterProfile(doc: CompendiumDoc, partyArmorClass: number): EnemyProfile | null {
  const hitPoints = Number((doc['hitPoints'] as { average?: unknown } | undefined)?.average ?? 0);
  if (!Number.isFinite(hitPoints) || hitPoints <= 0) return null;
  const armorClass = Number((doc['armor'] as { class?: unknown } | undefined)?.class ?? 10);
  const behaviors = Array.isArray(doc['behaviors']) ? (doc['behaviors'] as Record<string, unknown>[]) : [];
  const actions = behaviors
    .filter((behavior) => behavior['behaviorType'] === 'action')
    .map((behavior) => String(behavior['description'] ?? ''));
  const attacks = actions
    .map((text) => ({ damage: statedDamage(text), bonus: statedAttackBonus(text), text }))
    .filter((attack) => attack.damage > 0 && attack.bonus !== null);
  // The archive keeps the walk in a number and the rest in a line: "10 ft., fly 50 ft.".
  const speed = (doc['speed'] as Record<string, unknown> | undefined) ?? {};
  const walk = Number(speed['walk'] ?? 0);
  const flies = /fly \d+/i.test(String(speed['text'] ?? ''));
  const hitting = attacks.filter((attack) => /melee/i.test(attack.text));
  // Flying and barely walking means it never has to come down; so does having nothing
  // but a gun. Either way a party with no ranged attack can only watch.
  const staysAway = (flies && walk <= 10) || hitting.length === 0;
  if (attacks.length === 0) return null;
  // A creature takes one action a turn, so its round is its best attack, not all of them.
  const best = attacks
    .map((attack) => attack.damage * hitChance(attack.bonus as number, partyArmorClass))
    .sort((a, b) => b - a)[0] ?? 0;
  return {
    key: doc.key,
    name: doc.name,
    hitPoints: Math.round(hitPoints),
    armorClass: Number.isFinite(armorClass) ? armorClass : 10,
    challenge: String(doc['challengeRating'] ?? '?'),
    damagePerRound: Math.round(best * 10) / 10,
    themes: themesOf((doc['types'] as string[] | undefined) ?? [], doc.name),
    staysAway,
    imposes: imposedConditions(actions),
  };
}

export interface EnemyGroup {
  key: string;
  name: string;
  count: number;
  hitPointsEach: number;
  armorClass: number;
  challenge: string;
  damagePerRoundEach: number;
}

export interface GeneratedEncounter {
  groups: EnemyGroup[];
  hitPoints: number;
  damagePerRound: number;
  /** How close this came to the budget: 1 is exactly on it. */
  fit: { hitPoints: number; damage: number };
  /** Why these ones, in one sentence the GM can disagree with. */
  why: string;
  notes: string[];
}

/** A small deterministic generator: the same seed gives the same proposal. */
function shuffler(seed: number): () => number {
  let state = (seed | 0) === 0 ? 0x9e3779b9 : seed | 0;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) % 100000) / 100000;
  };
}

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);

function totalsOf(groups: EnemyGroup[]): { hitPoints: number; damagePerRound: number } {
  return {
    hitPoints: sum(groups.map((group) => group.hitPointsEach * group.count)),
    damagePerRound: Math.round(sum(groups.map((group) => group.damagePerRoundEach * group.count)) * 10) / 10,
  };
}

/** The fewest bodies a "nobody gets through" fight needs to be about bodies at all. */
export const CROWD_SIZE = 4;

/** How far a proposal is from the budget; smaller is better, 0 is exactly on it. */
function distance(groups: EnemyGroup[], budget: EncounterBudget): number {
  const totals = totalsOf(groups);
  const hp = budget.enemyHitPoints === 0 ? 0 : Math.abs(totals.hitPoints - budget.enemyHitPoints) / budget.enemyHitPoints;
  const damage = budget.enemyDamagePerRound === 0
    ? 0
    : Math.abs(totals.damagePerRound - budget.enemyDamagePerRound) / budget.enemyDamagePerRound;
  // Damage matters more: a fight that cannot hurt anyone is not a fight, while a few
  // hit points either way only changes how long it runs.
  return hp + damage * 1.5;
}

const groupOf = (profile: EnemyProfile, count: number): EnemyGroup => ({
  key: profile.key,
  name: profile.name,
  count,
  hitPointsEach: profile.hitPoints,
  armorClass: profile.armorClass,
  challenge: profile.challenge,
  damagePerRoundEach: profile.damagePerRound,
});

/**
 * The proposal: one kind of creature, and a second kind when one alone cannot come
 * close. Seeded, so the "again" button gives a different idea, not the same one.
 */
export interface PickOptions {
  /** A theme key from THEMES; anything else, or nothing, means the whole bestiary. */
  theme?: string;
  /** Bodies rather than champions: what the door goal needs (GOAL_SHAPE.crowd). */
  crowd?: boolean;
  /** What the party cannot do (F-081): those creatures are kept out of the proposal. */
  gaps?: PartyGaps;
  /** The GM says to press the hole anyway: his call, not the generator's (F-081). */
  challenge?: boolean;
}

export function pickEnemies(
  budget: EncounterBudget,
  party: PartyProfile,
  profiles: EnemyProfile[],
  seed = 1,
  options: PickOptions = {},
): GeneratedEncounter | null {
  const able = profiles.filter((profile) => profile.hitPoints > 0 && profile.damagePerRound > 0);
  // The holes (F-081). Not a difficulty setting: a party with nobody to shoot does not
  // lose to a flyer, it stands there. Unless the GM says to press the hole on purpose,
  // those creatures are left out — and when that empties the list, nothing is left out,
  // because a fight with the wrong enemy still beats no fight at all.
  const gaps = options.gaps;
  const press = options.challenge === true;
  const blocked = (profile: EnemyProfile): boolean => gaps === undefined || press
    ? false
    : (gaps.ranged && profile.staysAway) || (gaps.cures && profile.imposes.length > 0);
  const allowed = able.filter((profile) => !blocked(profile));
  const fighting = allowed.length === 0 ? able : allowed;
  const known = THEMES.some((theme) => theme.key === options.theme);
  const themed = known ? fighting.filter((profile) => profile.themes.includes(options.theme as string)) : fighting;
  // A theme too thin to fill the budget is still a theme: the GM asked for pirates, and
  // a short list of pirates beats a long list of whatever else the archive holds.
  const usable = themed.length === 0 ? fighting : themed;
  if (usable.length === 0 || budget.enemyHitPoints <= 0) return null;
  const crowd = options.crowd === true;
  const random = shuffler(seed);

  const singles: { groups: EnemyGroup[]; score: number }[] = [];
  for (const profile of usable) {
    const wanted = Math.max(1, Math.round(budget.enemyHitPoints / profile.hitPoints));
    for (const count of new Set([wanted, wanted - 1, wanted + 1])) {
      if (count < 1 || count > MAX_OF_ONE_KIND) continue;
      const groups = [groupOf(profile, count)];
      singles.push({ groups, score: distance(groups, budget) });
    }
  }
  singles.sort((a, b) => a.score - b.score);

  // Holding a door against one big creature is a duel, not a line. When the goal asks
  // for bodies, thin proposals drop out entirely — unless the bestiary has nothing else
  // to offer, and then a duel it is.
  const bodied = singles.filter((option) => sum(option.groups.map((group) => group.count)) >= CROWD_SIZE);
  const ranked = crowd && bodied.length > 0 ? bodied : singles;

  // Among the ten closest, pick one at random: a generator that always answers the same
  // creature is a list, not a generator.
  const shortlist = ranked.slice(0, 10);
  const chosen = shortlist[Math.floor(random() * shortlist.length)] ?? shortlist[0];
  if (chosen === undefined) return null;
  let groups = chosen.groups;

  // A second kind, when the first alone leaves a real gap — a leader beside the mob.
  const totals = totalsOf(groups);
  const missing = budget.enemyHitPoints - totals.hitPoints;
  if (missing > budget.enemyHitPoints * 0.25) {
    const fillers = usable
      .filter((profile) => profile.key !== groups[0]?.key && profile.hitPoints <= missing * 1.4)
      .map((profile) => ({
        profile,
        count: Math.max(1, Math.min(MAX_OF_ONE_KIND, Math.round(missing / profile.hitPoints))),
      }))
      .map((option) => ({
        groups: [...groups, groupOf(option.profile, option.count)],
      }))
      .map((option) => ({ ...option, score: distance(option.groups, budget) }))
      .sort((a, b) => a.score - b.score);
    const best = fillers[0];
    if (best !== undefined && best.score < distance(groups, budget)) groups = best.groups;
  }

  const final = totalsOf(groups);
  const rounds = final.damagePerRound === 0
    ? 0
    : Math.round((party.hitPointsNow / final.damagePerRound) * 10) / 10;
  const survives = party.damagePerRound === 0
    ? 0
    : Math.round((final.hitPoints / party.damagePerRound) * 10) / 10;

  const names = groups.map((group) => `${group.name} ×${String(group.count)}`).join(', ');
  return {
    groups,
    hitPoints: final.hitPoints,
    damagePerRound: final.damagePerRound,
    fit: {
      hitPoints: budget.enemyHitPoints === 0 ? 1 : Math.round((final.hitPoints / budget.enemyHitPoints) * 100) / 100,
      damage: budget.enemyDamagePerRound === 0
        ? 1
        : Math.round((final.damagePerRound / budget.enemyDamagePerRound) * 100) / 100,
    },
    why: `${names}: партія зжує їх приблизно за ${String(survives)} раунд(и), а вони знімуть із неї `
      + `${String(final.damagePerRound)} за раунд — усю партію за ${String(rounds)}.`,
    notes: [
      `Бюджет складності «${budget.difficulty}»: ${String(budget.enemyHitPoints)} ХП ворога й `
        + `${String(budget.enemyDamagePerRound)} шкоди за раунд.`,
      `Вийшло: ${String(final.hitPoints)} ХП і ${String(final.damagePerRound)} шкоди за раунд.`,
      `Шкода рахована по КБ партії ${String(party.armorClassAverage)}; числа ворогів — з бестіарію, не вигадані.`,
      ...(gaps === undefined
        ? []
        : (Object.keys(GAP_UK) as (keyof PartyGaps)[])
          .filter((hole) => gaps[hole])
          .map((hole) => (press
            ? `Виклик на слабке місце: ${GAP_UK[hole]}. Ти сам цього попросив.`
            : `Дірка партії: ${GAP_UK[hole]} — таких ворогів не брав.`))),
      ...(known && themed.length === 0
        ? [`Тема «${String(options.theme)}» у бестіарії порожня — взято з усіх.`]
        : known
          ? [`Тема: ${THEMES.find((theme) => theme.key === options.theme)?.uk ?? ''} (придатних ${String(usable.length)}).`]
          : []),
    ],
  };
}
