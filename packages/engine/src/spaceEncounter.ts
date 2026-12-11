// A space encounter (F-082): the fight generator, with ships instead of creatures.
//
// The ground generator (F-078 … F-081) already knows how to turn "how hard" and "what
// winning means" into a budget, and a budget into a proposal with a sentence saying why.
// None of that changes in space. Only the two sides do:
//   - the party is the party's ship — its hull and shields as they are right now, its
//     armour class, and the one shot a round its gunner puts out;
//   - the enemies are ships put together from the book the way a space fight already
//     does it (F-124): a size, a tier, standard armour, shields and guns for the size.
// Nothing is invented and nothing is rolled (ADR 0007): the same numbers the space fight
// shows are the numbers the generator weighs.
import type { Compendium } from '../../compendium/src/index.js';
import type { Explanation, ShipState } from '@holotable/protocol';
import type { ShipSize } from '../../schema/src/rawShip.js';
import { enemyShip } from './enemyShip.js';
import { computeShip } from './ship.js';
import { averageDamage, hitChance, type FighterProfile, type PartyProfile } from './encounter.js';
import type { EnemyProfile, GeneratedEncounter } from './generator.js';

/** The sizes a generated enemy can have — the same list the space fight offers (F-124). */
export const SPACE_SIZES: ShipSize[] = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'];

/**
 * The armour class the budget assumes an enemy ship has while working out how much of
 * our gunner's fire lands. Deflection armour on a small hull gives about this; it is an
 * assumption, said out loud, as the ground generator says its own.
 */
export const ASSUMED_ENEMY_SHIP_ARMOR_CLASS = 14;

/** A crewed gun on an enemy ship: the ship's weapon ability and a gunner's +2 — as F-124 counts it. */
export const ENEMY_GUNNER_BONUS = 2;

/** What the budget reads of our ship: the engine's numbers (a ShipSummary has them all). */
export interface ShipForBudget {
  name: string;
  slug: string;
  tier: number;
  hull: { max: number };
  shields: { max: number } | null;
  armorClass: number;
  weaponAbilityModifier: number;
  weapons: { name: string; damage: string }[];
}

/** One seat of our ship's crew, with what the engine knows of the person in it. */
export interface CrewSeat {
  character: string;
  name: string;
  deployment: string;
  proficiencyBonus: number;
}

/** What our crew cannot do in this fight, because the station is empty. */
export interface CrewGaps {
  pilot: boolean;
  gunner: boolean;
  mechanic: boolean;
  operator: boolean;
}

export const CREW_GAP_UK: Record<keyof CrewGaps, string> = {
  pilot: 'пілота немає — керувати (Helm) нікому, корабель не маневрує',
  gunner: 'навідника немає — стріляє той, хто вільний, і без бонусу посади',
  mechanic: 'механіка немає — корпус у бою ніхто не латає (Patch)',
  operator: 'оператора немає — ніхто не сканує й не заважає ворогу',
};

const STATION_OF: Record<keyof CrewGaps, string> = {
  pilot: 'Pilot', gunner: 'Gunner', mechanic: 'Mechanic', operator: 'Operator',
};

export function crewGaps(crew: CrewSeat[]): CrewGaps {
  const has = (station: string): boolean => crew.some((seat) => seat.deployment === station);
  return {
    pilot: !has(STATION_OF.pilot),
    gunner: !has(STATION_OF.gunner),
    mechanic: !has(STATION_OF.mechanic),
    operator: !has(STATION_OF.operator),
  };
}

const round1 = (value: number): number => Math.round(value * 10) / 10;

/**
 * Who fires which gun this round. The book: "The Fire action may be taken multiple times
 * on a ship's turn, but normally only once per weapon", and firing from the helm comes
 * with disadvantage. So every gun fires once, each by someone free — the gunner first,
 * then the rest of the crew by proficiency; the pilot keeps to the helm.
 */
export function shotsOf(
  ship: { weaponAbilityModifier: number; weapons: { name: string; damage: string }[] },
  crew: CrewSeat[],
): { weapon: string; average: number; by: string; toHit: number }[] {
  const shooters = [
    ...crew.filter((seat) => seat.deployment === 'Gunner'),
    ...crew.filter((seat) => seat.deployment !== 'Gunner' && seat.deployment !== 'Pilot')
      .sort((a, b) => b.proficiencyBonus - a.proficiencyBonus),
  ];
  const guns = [...ship.weapons].sort((a, b) => averageDamage(b.damage) - averageDamage(a.damage));
  return guns.slice(0, shooters.length).map((gun, i) => {
    const seat = shooters[i] as CrewSeat;
    return { weapon: gun.name, average: averageDamage(gun.damage), by: seat.name, toHit: ship.weaponAbilityModifier + seat.proficiencyBonus };
  });
}

/**
 * Our ship as the budget sees a party: one fighter. What it has left to lose is the hull
 * and the shields as they are now; what it deals is every gun it can man, once a round,
 * at the ship's weapon ability plus the proficiency of whoever fires it.
 */
export function shipPartyProfile(
  ship: ShipForBudget,
  state: ShipState,
  crew: CrewSeat[],
): PartyProfile {
  const hullNow = Math.max(0, ship.hull.max - (state.hullPointsLost ?? 0));
  const shieldsMax = ship.shields?.max ?? 0;
  const shieldsNow = Math.max(0, shieldsMax - (state.shieldPointsLost ?? 0));
  const max = ship.hull.max + shieldsMax;
  const now = hullNow + shieldsNow;
  const shots = hullNow === 0 ? [] : shotsOf(ship, crew);
  const landed = (shot: { average: number; toHit: number }): number => hitChance(shot.toHit, ASSUMED_ENEMY_SHIP_ARMOR_CLASS) * shot.average;
  const damagePerRound = round1(shots.reduce((total, shot) => total + landed(shot), 0));
  const best = shots[0];
  const fighter: FighterProfile = {
    slug: ship.slug,
    name: ship.name,
    level: ship.tier,
    maxHitPoints: max,
    hitPointsNow: now,
    armorClass: ship.armorClass,
    bestAttack: best === undefined ? null : { name: best.weapon, toHit: best.toHit, average: best.average },
    damagePerRound,
    hasRanged: true,
    hasMelee: false,
    heals: crew.some((seat) => seat.deployment === 'Mechanic'),
    cures: false,
    left: { forcePoints: 0, techPoints: 0, hitDice: 0, superiorityDice: 0 },
    conditions: state.conditions ?? [],
    exhaustion: state.systemDamage ?? 0,
    down: hullNow === 0,
  };
  const gunner = crew.some((seat) => seat.deployment === 'Gunner');
  const explain: Explanation = {
    total: damagePerRound,
    parts: shots.map((shot) => ({
      label: `${shot.weapon} (${shot.by}, ${shot.toHit >= 0 ? '+' : ''}${String(shot.toHit)} по КБ ${String(ASSUMED_ENEMY_SHIP_ARMOR_CLASS)})`,
      value: round1(landed(shot)),
    })),
    notes: [
      shots.length === 0
        ? 'Стріляти нікому — або корпус на нулі, або на кораблі тільки пілот.'
        : `За раунд стріляє кожна гармата, на яку є вільна людина: ${shots.map((shot) => `${shot.by} — ${shot.weapon}`).join(', ')}. Пілот тримає штурвал.`,
      ...(gunner ? [] : ['Навідника немає — гармати беруть інші, з власним бонусом майстерності.']),
      `КБ ворога для цього розрахунку — ${String(ASSUMED_ENEMY_SHIP_ARMOR_CLASS)}: припущення, як і на землі.`,
    ],
  };
  return {
    fighters: [fighter],
    standing: fighter.down ? 0 : 1,
    averageLevel: ship.tier,
    hitPointsNow: now,
    hitPointsMax: max,
    damagePerRound,
    armorClassAverage: ship.armorClass,
    armorClassLowest: ship.armorClass,
    freshness: max === 0 ? 0 : Math.round((now / max) * 100) / 100,
    explain,
  };
}

/** The key a generated enemy ship goes by: size and tier, which is all F-124 needs to add it. */
export const shipKey = (size: ShipSize, tier: number): string => `${size}:${String(tier)}`;

export function parseShipKey(key: string): { size: ShipSize; tier: number } | null {
  const [size, tier] = key.split(':');
  if (!SPACE_SIZES.includes(size as ShipSize)) return null;
  const n = Number(tier);
  return Number.isInteger(n) && n >= 0 && n <= 5 ? { size: size as ShipSize, tier: n } : null;
}

/**
 * Every enemy ship the generator may propose, as profiles the picker understands: each
 * size of the book at tiers from 0 to two above ours. Its hit points are hull and shields
 * together; its damage is every gun firing once a round — an enemy ship has a gunner at
 * each — at our armour class.
 */
export function enemyShipProfiles(compendium: Compendium, ourArmorClass: number, ourTier: number): EnemyProfile[] {
  const top = Math.min(5, Math.max(1, ourTier + 2));
  const out: EnemyProfile[] = [];
  for (const size of SPACE_SIZES) {
    for (let tier = 0; tier <= top; tier++) {
      const ship = computeShip(enemyShip(compendium, size, tier, size, shipKey(size, tier)), compendium);
      const toHit = ship.weaponAbilityModifier + ENEMY_GUNNER_BONUS;
      const damage = ship.weapons.reduce((total, weapon) => total + hitChance(toHit, ourArmorClass) * averageDamage(weapon.damage), 0);
      out.push({
        key: shipKey(size, tier),
        name: `${size}, тір ${String(tier)}`,
        hitPoints: ship.hull.max + (ship.shields?.max ?? 0),
        armorClass: ship.armorClass,
        challenge: `тір ${String(tier)}`,
        damagePerRound: round1(damage),
        themes: [],
        staysAway: false,
        imposes: [],
      });
    }
  }
  return out;
}

/**
 * The ships worth offering for a budget. The book has few sizes, so the picker's random
 * shortlist would otherwise take hopeless ones; a ship that alone is half as much again
 * as the whole budget is left out — unless nothing is left, and then the smallest stays.
 */
export function fittingShips(profiles: EnemyProfile[], enemyHitPoints: number): EnemyProfile[] {
  const fit = profiles.filter((profile) => profile.hitPoints <= enemyHitPoints * 1.5);
  if (fit.length > 0) return fit;
  const smallest = [...profiles].sort((a, b) => a.hitPoints - b.hitPoints)[0];
  return smallest === undefined ? [] : [smallest];
}

/**
 * The picker's words are a party's words; in space the party is one ship. Its sentences
 * are said again in the ship's terms, and the note that names the bestiary names the book
 * the ships came from instead.
 */
export function inSpaceWords(encounter: GeneratedEncounter, shipName: string, ourArmorClass: number): GeneratedEncounter {
  return {
    ...encounter,
    why: encounter.why
      .replace('партія зжує їх', `«${shipName}» зіб'є їх`)
      .replace('знімуть із неї', 'знімуть із неї корпусу й щитів')
      .replace('усю партію за', 'увесь корабель за'),
    notes: encounter.notes.map((note) => (note.startsWith('Шкода рахована по КБ партії')
      ? `Шкода рахована по КБ «${shipName}» ${String(ourArmorClass)}; ворожі кораблі зібрані з книги так само, як у космічному бою (F-124): розмір, тір, стандартна броня, щити й гармати під розмір — не вигадані.`
      : note)),
  };
}
