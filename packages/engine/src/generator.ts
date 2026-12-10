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
import { hitChance, type EncounterBudget, type PartyProfile } from './encounter.js';

/** The most of one kind the table can keep track of; beyond this a fight stops being fun. */
export const MAX_OF_ONE_KIND = 8;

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
 * One creature of the bestiary, as the generator needs it. Returns null for a document
 * that cannot fight — no hit points, or no action that deals damage.
 */
export function monsterProfile(doc: CompendiumDoc, partyArmorClass: number): EnemyProfile | null {
  const hitPoints = Number((doc['hitPoints'] as { average?: unknown } | undefined)?.average ?? 0);
  if (!Number.isFinite(hitPoints) || hitPoints <= 0) return null;
  const armorClass = Number((doc['armor'] as { class?: unknown } | undefined)?.class ?? 10);
  const behaviors = Array.isArray(doc['behaviors']) ? (doc['behaviors'] as Record<string, unknown>[]) : [];
  const attacks = behaviors
    .filter((behavior) => behavior['behaviorType'] === 'action')
    .map((behavior) => String(behavior['description'] ?? ''))
    .map((text) => ({ damage: statedDamage(text), bonus: statedAttackBonus(text) }))
    .filter((attack) => attack.damage > 0 && attack.bonus !== null);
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
export function pickEnemies(
  budget: EncounterBudget,
  party: PartyProfile,
  profiles: EnemyProfile[],
  seed = 1,
): GeneratedEncounter | null {
  const usable = profiles.filter((profile) => profile.hitPoints > 0 && profile.damagePerRound > 0);
  if (usable.length === 0 || budget.enemyHitPoints <= 0) return null;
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

  // Among the ten closest, pick one at random: a generator that always answers the same
  // creature is a list, not a generator.
  const shortlist = singles.slice(0, 10);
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
    ],
  };
}
