// A fight made to measure (F-079…F-082): what the generator proposes to the GM.
//
// Part of the table of handlers (F-196): see game.ts for what each of them is given.
import {
  partyProfile,
  encounterBudget,
  pickEnemies,
  DIFFICULTIES,
  THEMES,
  GOALS,
  GOAL_SHAPE,
  GOAL_WIN,
  applyGoal,
  type Difficulty,
  type Goal,
  partyGaps,
  GAP_UK,
  shipPartyProfile,
  crewGaps,
  CREW_GAP_UK,
  enemyShipProfiles,
  fittingShips,
  inSpaceWords,
  parseShipKey,
  type CrewSeat,
  type CrewGaps,
} from '../../../../packages/engine/src/index.js';
import type { Game, Handlers } from './game.js';

export function encounterHandlers(game: Game) {
  const { send, compendium, sheets, state, enemyProfiles, kit, shipSummaries, ships } = game;

  return {
    // A word in the glossary (F-033): the GM edits, the file is written, and every
    // screen gets the new glossary at once.
    // Finding any compendium term to translate (F-052). Read-only, GM only.
    // The fight generator (F-079): a proposal, never a change. Nothing reaches the
    // fight until the GM presses the button that puts them there — the ordinary "add enemies".
    'generate-encounter': ({ data, socket, who }) => {
      if (who.role !== 'gm') {
        send(socket, { type: 'refused', reason: 'бій генерує майстер' });
        return;
      }
      const asked = String((data as { difficulty?: unknown }).difficulty ?? 'normal');
      const difficulty = (DIFFICULTIES as readonly string[]).includes(asked) ? asked as Difficulty : 'normal';
      const rawSeed = (data as { seed?: unknown }).seed;
      const seed = typeof rawSeed === 'number' && Number.isFinite(rawSeed)
        ? Math.abs(Math.trunc(rawSeed)) % 1000000
        : Math.abs(Date.now()) % 1000000;
      const askedTheme = String((data as { theme?: unknown }).theme ?? 'any');
      const theme = THEMES.some((one) => one.key === askedTheme) ? askedTheme : 'any';
      const askedGoal = String((data as { goal?: unknown }).goal ?? 'destroy');
      const goal = (GOALS as readonly string[]).includes(askedGoal) ? askedGoal as Goal : 'destroy';
      const challenge = (data as { challenge?: unknown }).challenge === true;
      // In space (F-082): the party's ship against ships built from the book, through the
      // same budget and the same picker. The gaps are the empty stations.
      if ((data as { space?: unknown }).space === true) {
        const ours = Object.values(shipSummaries())[0];
        if (ours === undefined) {
          send(socket, { type: 'refused', reason: 'у партії немає корабля — космічній зустрічі нема з ким' });
          return;
        }
        const crew: CrewSeat[] = ours.crew.map((seat) => ({
          character: seat.character,
          name: sheets[seat.character]?.name ?? seat.character,
          deployment: seat.deployment,
          proficiencyBonus: sheets[seat.character]?.proficiencyBonus ?? 2,
        }));
        const ship = shipPartyProfile(ours, ships.one(ours.slug) ?? {}, crew);
        const holes = crewGaps(crew);
        const spaceBudget = applyGoal(encounterBudget(ship, difficulty), goal);
        const fleet = fittingShips(enemyShipProfiles(compendium, ours.armorClass, ours.tier), spaceBudget.enemyHitPoints);
        const picked = pickEnemies(spaceBudget, ship, fleet, seed, {
          crowd: GOAL_SHAPE[goal].crowd,
        });
        const found = picked === null ? null : inSpaceWords(picked, ours.name, ours.armorClass);
        send(socket, {
          type: 'encounter-proposal',
          difficulty,
          seed,
          theme: 'any',
          goal,
          goalNote: GOAL_WIN[goal],
          challenge: false,
          gaps: (Object.keys(CREW_GAP_UK) as (keyof CrewGaps)[])
            .filter((hole) => holes[hole])
            .map((hole) => ({ key: hole, uk: CREW_GAP_UK[hole] })),
          budget: {
            rounds: spaceBudget.rounds,
            enemyHitPoints: spaceBudget.enemyHitPoints,
            enemyDamagePerRound: spaceBudget.enemyDamagePerRound,
            hitPointsAtStake: spaceBudget.hitPointsAtStake,
            notes: spaceBudget.notes,
          },
          party: {
            standing: ship.standing,
            hitPointsNow: ship.hitPointsNow,
            hitPointsMax: ship.hitPointsMax,
            damagePerRound: ship.damagePerRound,
            armorClassAverage: ship.armorClassAverage,
            freshness: ship.freshness,
            explain: ship.explain,
          },
          encounter: found === null ? null : {
            ...found,
            groups: found.groups.map((group) => {
              const size = parseShipKey(group.key);
              return size === null ? group : { ...group, ship: size };
            }),
          },
          space: { ship: ours.slug, name: ours.name },
        });
        return;
      }
      const party = partyProfile(Object.values(sheets), (slug) => state.one(slug) ?? {}, kit());
      const gaps = partyGaps(party);
      const budget = applyGoal(encounterBudget(party, difficulty), goal);
      const encounter = pickEnemies(budget, party, enemyProfiles(party.armorClassAverage), seed, {
        theme,
        crowd: GOAL_SHAPE[goal].crowd,
        gaps,
        challenge,
      });
      send(socket, {
        type: 'encounter-proposal',
        difficulty,
        seed,
        theme,
        goal,
        goalNote: GOAL_WIN[goal],
        challenge,
        gaps: (Object.keys(GAP_UK) as (keyof typeof GAP_UK)[])
          .filter((hole) => gaps[hole])
          .map((hole) => ({ key: hole, uk: GAP_UK[hole] })),
        budget: {
          rounds: budget.rounds,
          enemyHitPoints: budget.enemyHitPoints,
          enemyDamagePerRound: budget.enemyDamagePerRound,
          hitPointsAtStake: budget.hitPointsAtStake,
          notes: budget.notes,
        },
        party: {
          standing: party.standing,
          hitPointsNow: party.hitPointsNow,
          hitPointsMax: party.hitPointsMax,
          damagePerRound: party.damagePerRound,
          armorClassAverage: party.armorClassAverage,
          freshness: party.freshness,
          explain: party.explain,
        },
        encounter,
      });
    },
  } satisfies Partial<Handlers>;
}
