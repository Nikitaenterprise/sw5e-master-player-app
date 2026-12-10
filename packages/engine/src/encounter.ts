// The fight budget (F-078): how much of a fight these five can take right now.
//
// ADR 0008: the difficulty is worked out FROM THE PARTY, not from a table. The books
// in vendor/ have no encounter-difficulty table — no experience thresholds by level,
// no multipliers for a crowd — so any table would be imported from another game and
// dressed up as a rule. Worse, a table knows nothing about a party that has already
// fought twice today and is out of force points.
//
// So the budget is a function of what these characters are at this minute: what they
// can deal in a round, what they can take, and how fresh they are. Every number it
// produces carries the parts it was made of, the way the GM card explains its numbers
// (F-042) — a generator the GM cannot argue with is a generator he will not trust.
//
// Nothing here is stored (ADR 0003), and nothing here rolls dice (ADR 0007): it is
// arithmetic on the sheets, done when asked.
import type { CharacterState, Explanation, SheetSummary } from '@holotable/protocol';
import { usedOf } from '@holotable/protocol';

/** Said in words, as the GM screen will say it — never as a number. */
export type Difficulty = 'warmup' | 'normal' | 'hard' | 'deadly';

export const DIFFICULTIES: Difficulty[] = ['warmup', 'normal', 'hard', 'deadly'];

export const DIFFICULTY_UK: Record<Difficulty, string> = {
  warmup: 'розминка',
  normal: 'нормальний',
  hard: 'важкий',
  deadly: 'можуть загинути',
};

/**
 * What each level of difficulty means, in the only terms the table can feel: how long
 * the fight runs, and how much of what the party has left it costs them.
 */
export const DIFFICULTY_SHAPE: Record<Difficulty, { rounds: number; share: number }> = {
  warmup: { rounds: 2, share: 0.15 },
  normal: { rounds: 3, share: 0.3 },
  hard: { rounds: 4, share: 0.5 },
  deadly: { rounds: 5, share: 0.75 },
};

/**
 * The armour class the budget assumes an enemy has while working out how much of the
 * party's damage actually lands. It is an assumption, not a rule, so it is stated out
 * loud in the explanation and can be overridden once a real enemy is chosen (F-079).
 */
export const ASSUMED_ENEMY_ARMOR_CLASS = 13;

/** The average of a damage expression as the sheet writes it: "1d12 + 3" → 9.5. */
export function averageDamage(expression: string): number {
  let total = 0;
  for (const part of expression.replace(/\s+/g, '').split(/(?=[+-])/)) {
    const dice = /^([+-]?)(\d*)d(\d+)$/i.exec(part);
    if (dice !== null) {
      const sign = dice[1] === '-' ? -1 : 1;
      const count = dice[2] === '' ? 1 : Number(dice[2]);
      total += sign * count * ((Number(dice[3]) + 1) / 2);
      continue;
    }
    const flat = /^([+-]?)(\d+)$/.exec(part);
    if (flat !== null) total += (flat[1] === '-' ? -1 : 1) * Number(flat[2]);
  }
  return Math.round(total * 100) / 100;
}

/** The share of attacks that land: a d20 roll, with the book's floor and ceiling. */
export function hitChance(attackBonus: number, armorClass: number): number {
  const needed = armorClass - attackBonus;
  // A natural 1 always misses and a natural 20 always hits, so 5% either way.
  return Math.min(0.95, Math.max(0.05, (21 - needed) / 20));
}

export interface FighterProfile {
  slug: string;
  name: string;
  level: number;
  maxHitPoints: number;
  /** Hit points right now, temporary ones included — what the enemy has to chew. */
  hitPointsNow: number;
  armorClass: number;
  /** The best attack on the sheet, by average damage that lands. */
  bestAttack: { name: string; toHit: number; average: number } | null;
  /** Average damage this one puts out in a round against the assumed enemy. */
  damagePerRound: number;
  hasRanged: boolean;
  hasMelee: boolean;
  /** Knows a power the book says gives hit points back (F-081). */
  heals: boolean;
  /** Knows a power the book says ends a condition, a disease or exhaustion (F-081). */
  cures: boolean;
  /** What is left to spend: the fuel the party brings into the fight. */
  left: { forcePoints: number; techPoints: number; hitDice: number; superiorityDice: number };
  conditions: string[];
  exhaustion: number;
  /** Out of the fight for the purposes of a budget: unconscious or dead. */
  down: boolean;
}

export interface PartyProfile {
  fighters: FighterProfile[];
  /** Everyone who can still act. A character at 0 hit points is not a sword. */
  standing: number;
  averageLevel: number;
  hitPointsNow: number;
  hitPointsMax: number;
  /** Average damage the standing party lands in one round. */
  damagePerRound: number;
  armorClassAverage: number;
  armorClassLowest: number;
  /** 0…1 — how much of its hit points the party still has. */
  freshness: number;
  explain: Explanation;
}

const num = (value: unknown): number => (typeof value === 'number' ? value : 0);

/**
 * What the party can do besides hit things (F-081). The sets hold power names, read
 * out of the archive rather than listed by hand: see healingKit.
 */
export interface PartyKit {
  heals: Set<string>;
  cures: Set<string>;
}

/** Every power on a sheet, book ones and the owner's own. */
const powersOf = (sheet: SheetSummary): string[] =>
  sheet.details.casting.flatMap((casting) => [...casting.powers, ...casting.customPowers]);

/** The book says someone gets hit points back. */
const HEALS = /regains? [^.]{0,30}hit points/i;

/**
 * The book says a condition, a disease or exhaustion ends. Narrow on purpose: a power
 * that inflicts a condition also names it, so only the wording of undoing one counts.
 */
const CURES = /(end (either )?one (disease|condition))|(neutralize the (poison|disease))|(exhaustion level by one)/i;

/**
 * Which powers heal and which cure, read from the archive's own text. Pass the power
 * documents; the engine never guesses from a name.
 */
export function healingKit(powers: { name: string; description?: unknown }[]): PartyKit {
  const kit: PartyKit = { heals: new Set(), cures: new Set() };
  for (const power of powers) {
    const text = typeof power.description === 'string' ? power.description : '';
    if (HEALS.test(text)) kit.heals.add(power.name);
    if (CURES.test(text)) kit.cures.add(power.name);
  }
  return kit;
}

/** One character, as the budget sees them: what they deal, what they can take, what's left. */
export function fighterProfile(
  sheet: SheetSummary,
  state: CharacterState,
  kit: PartyKit = { heals: new Set(), cures: new Set() },
): FighterProfile {
  const lost = num(state.hitPointsLost);
  const temporary = num(state.temporaryHitPoints);
  const hitPointsNow = Math.max(0, sheet.maxHitPoints - lost) + temporary;
  const attacks = sheet.attacks.map((attack) => ({
    name: attack.name,
    toHit: attack.toHit,
    average: averageDamage(attack.damageDice),
    kind: attack.kind,
  }));
  const landed = attacks.map((attack) => ({
    attack,
    value: attack.average * hitChance(attack.toHit, ASSUMED_ENEMY_ARMOR_CLASS),
  }));
  const best = landed.sort((a, b) => b.value - a.value)[0];
  const hitDiceLeft = sheet.hitDice
    .reduce((sum, die) => sum + Math.max(0, die.count - usedOf(state.hitDiceUsed, die.size)), 0);
  return {
    slug: sheet.slug,
    name: sheet.name,
    level: sheet.details.level,
    maxHitPoints: sheet.maxHitPoints,
    hitPointsNow,
    armorClass: sheet.armorClass,
    bestAttack: best === undefined
      ? null
      : { name: best.attack.name, toHit: best.attack.toHit, average: best.attack.average },
    damagePerRound: best === undefined ? 0 : Math.round(best.value * 100) / 100,
    hasRanged: attacks.some((attack) => attack.kind === 'ranged'),
    hasMelee: attacks.some((attack) => attack.kind === 'melee'),
    heals: powersOf(sheet).some((power) => kit.heals.has(power)),
    cures: powersOf(sheet).some((power) => kit.cures.has(power)),
    left: {
      forcePoints: Math.max(0, (sheet.forcePoints?.max ?? 0) - num(state.forcePointsUsed)),
      techPoints: Math.max(0, (sheet.techPoints?.max ?? 0) - num(state.techPointsUsed)),
      hitDice: hitDiceLeft,
      superiorityDice: Math.max(0, (sheet.superiority?.quantity ?? 0) - num(state.superiorityDiceUsed)),
    },
    conditions: Array.isArray(state.conditions) ? (state.conditions as string[]) : [],
    exhaustion: num(state.exhaustion),
    down: Math.max(0, sheet.maxHitPoints - lost) === 0,
  };
}

/**
 * What the party cannot do (F-081). A fight it loses for lack of a tool is not a hard
 * fight, it is a wasted evening — so the generator reads the holes before it picks.
 * Only those still standing count: the healer lying face down is not healing anyone.
 */
export interface PartyGaps {
  /** Nobody can hit anything that stays out of reach. */
  ranged: boolean;
  /** Nobody can give hit points back. */
  healing: boolean;
  /** Nobody can end a condition. */
  cures: boolean;
}

export const GAP_UK: Record<keyof PartyGaps, string> = {
  ranged: 'нікому стріляти — той, хто тримається віддалік, недосяжний',
  healing: 'нікому лікувати — кожне влучання лишається до кінця бою',
  cures: 'нічим зняти умову — приголомшення чи параліч тримається до кінця',
};

/** The holes this party brings to the fight right now. */
export function partyGaps(party: PartyProfile): PartyGaps {
  const standing = party.fighters.filter((fighter) => !fighter.down);
  const anyone = standing.length === 0 ? party.fighters : standing;
  return {
    ranged: !anyone.some((fighter) => fighter.hasRanged),
    healing: !anyone.some((fighter) => fighter.heals),
    cures: !anyone.some((fighter) => fighter.cures),
  };
}

/**
 * The party as the budget sees it. Only those still standing count towards what the
 * party deals; everyone counts towards what it has left to lose, because a downed
 * friend is exactly what the rest will spend the fight saving.
 */
export function partyProfile(
  sheets: SheetSummary[],
  stateOf: (slug: string) => CharacterState = () => ({}),
  kit: PartyKit = { heals: new Set(), cures: new Set() },
): PartyProfile {
  const fighters = sheets.map((sheet) => fighterProfile(sheet, stateOf(sheet.slug), kit));
  const standing = fighters.filter((fighter) => !fighter.down);
  const hitPointsNow = fighters.reduce((sum, fighter) => sum + fighter.hitPointsNow, 0);
  const hitPointsMax = fighters.reduce((sum, fighter) => sum + fighter.maxHitPoints, 0);
  const damagePerRound = Math.round(standing.reduce((sum, fighter) => sum + fighter.damagePerRound, 0) * 10) / 10;
  const armorClasses = standing.map((fighter) => fighter.armorClass);
  const averageLevel = fighters.length === 0
    ? 0
    : Math.round((fighters.reduce((sum, fighter) => sum + fighter.level, 0) / fighters.length) * 10) / 10;
  const freshness = hitPointsMax === 0 ? 1 : Math.round((hitPointsNow / hitPointsMax) * 100) / 100;

  const explain: Explanation = {
    total: damagePerRound,
    parts: standing.map((fighter) => ({
      label: `${fighter.name}: ${fighter.bestAttack?.name ?? 'без зброї'}`,
      value: fighter.damagePerRound,
    })),
    notes: [
      `Шкода за раунд — найкраща атака кожного, помножена на шанс влучити по КБ ${String(ASSUMED_ENEMY_ARMOR_CLASS)}.`,
      `Стоять на ногах: ${String(standing.length)} з ${String(fighters.length)}.`,
      `Здоровʼя партії: ${String(hitPointsNow)} з ${String(hitPointsMax)}.`,
    ],
  };

  return {
    fighters,
    standing: standing.length,
    averageLevel,
    hitPointsNow,
    hitPointsMax,
    damagePerRound,
    armorClassAverage: armorClasses.length === 0
      ? 0
      : Math.round((armorClasses.reduce((sum, value) => sum + value, 0) / armorClasses.length) * 10) / 10,
    armorClassLowest: armorClasses.length === 0 ? 0 : Math.min(...armorClasses),
    freshness,
    explain,
  };
}

export interface EncounterBudget {
  difficulty: Difficulty;
  /** How many rounds the fight is meant to run. */
  rounds: number;
  /** Total hit points the enemies should have between them. */
  enemyHitPoints: number;
  /** Damage that should reach the party each round, after misses. */
  enemyDamagePerRound: number;
  /** What the party is meant to lose by the end of it. */
  hitPointsAtStake: number;
  explain: Explanation;
  /** What the GM should know before trusting the number, in his own language. */
  notes: string[];
}

/**
 * The budget for one fight. Two numbers come out of it: how much enemy there should be
 * (so the fight lasts the rounds that difficulty promises) and how hard it should hit
 * (so it costs the party the share that difficulty promises).
 *
 * A beaten party gets a smaller fight on both counts, and that is the whole point of
 * counting from the party rather than from a table.
 */
export function encounterBudget(party: PartyProfile, difficulty: Difficulty): EncounterBudget {
  const { rounds, share } = DIFFICULTY_SHAPE[difficulty];
  // Half of the pressure a party can stand comes from how many hit points it has left;
  // the other half it keeps whatever happened, because skill does not bleed.
  const endurance = Math.round((0.5 + 0.5 * party.freshness) * 100) / 100;
  const enemyHitPoints = Math.round(party.damagePerRound * rounds * endurance);
  const hitPointsAtStake = Math.round(party.hitPointsNow * share);
  const enemyDamagePerRound = rounds === 0 ? 0 : Math.round(hitPointsAtStake / rounds);

  const notes = [
    `Складність «${DIFFICULTY_UK[difficulty]}»: бій на ${String(rounds)} раунд(и) і ${String(Math.round(share * 100))}% здоровʼя партії.`,
    'Числа — з цієї партії на цю мить, а не з таблиці складності: такої таблиці в книгах SW5e немає (ADR 0008).',
  ];
  if (party.freshness < 0.75) {
    notes.push(`Партія побита (${String(Math.round(party.freshness * 100))}% здоровʼя) — бюджет менший за ранковий.`);
  }
  if (party.standing < party.fighters.length) {
    notes.push(`${String(party.fighters.length - party.standing)} з партії лежить — їхня шкода не рахується.`);
  }

  return {
    difficulty,
    rounds,
    enemyHitPoints,
    enemyDamagePerRound,
    hitPointsAtStake,
    explain: {
      total: enemyHitPoints,
      parts: [
        { label: 'шкода партії за раунд', value: party.damagePerRound },
        { label: 'раундів', value: rounds },
        { label: 'витривалість партії (0,5 + половина здоровʼя)', value: endurance },
      ],
      notes,
    },
    notes,
  };
}

/**
 * What winning means, beyond killing everyone (F-080). The starship chapter's advice on
 * encounter goals works on the ground too: a fight the party must survive is not the
 * same fight as one it must win.
 */
export type Goal = 'destroy' | 'escape' | 'hold' | 'door';

export const GOALS: Goal[] = ['destroy', 'escape', 'hold', 'door'];

export const GOAL_UK: Record<Goal, string> = {
  destroy: 'Вибити всіх',
  escape: 'Відірватись',
  hold: 'Протриматись',
  door: 'Не пустити',
};

/** What the GM says at the table when the fight starts. */
export const GOAL_WIN: Record<Goal, string> = {
  destroy: 'Бій закінчується, коли падає останній ворог.',
  escape: 'Перемога — вийти з поля, а не добити: рахуй шлях у раундах, не трупи.',
  hold: 'Перемога — протриматись домовлені раунди: вороги мусять пережити кілька заходів.',
  door: 'Перемога — жоден не проходить далі: рахуй тих, хто проскочив, а не тих, хто впав.',
};

/**
 * How the goal spends the same budget. Nothing here is a house rule about damage: the
 * numbers stay the book's, only the share of the budget moves between staying power and
 * threat. A party that does not have to finish anyone off pays less for enemy hit points
 * and more for the pressure; a party that must stand for several rounds needs enemies
 * that live that long. `crowd` asks for bodies rather than champions.
 */
export const GOAL_SHAPE: Record<Goal, { hitPoints: number; damage: number; crowd: boolean }> = {
  destroy: { hitPoints: 1, damage: 1, crowd: false },
  escape: { hitPoints: 0.6, damage: 1.2, crowd: false },
  hold: { hitPoints: 1.5, damage: 0.9, crowd: false },
  door: { hitPoints: 1.3, damage: 0.8, crowd: true },
};

/** The same budget, spent the way the goal needs it. */
export function applyGoal(budget: EncounterBudget, goal: Goal): EncounterBudget {
  const shape = GOAL_SHAPE[goal];
  if (goal === 'destroy') return budget;
  return {
    ...budget,
    enemyHitPoints: Math.round(budget.enemyHitPoints * shape.hitPoints),
    enemyDamagePerRound: Math.round(budget.enemyDamagePerRound * shape.damage),
    notes: [...budget.notes, `Мета «${GOAL_UK[goal]}»: ${GOAL_WIN[goal]}`],
  };
}
