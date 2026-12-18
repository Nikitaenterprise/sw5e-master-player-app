// The ship and who sits where (F-060, F-063, F-132).
//
// Part of the table of handlers (F-196): see game.ts for what each of them is given.
import {
  parseShipDamage,
  parseShipSet,
  parseCrewSet,
  parseShipTurn,
  parseShipDestructionSave,
  parseShipPower,
  checkShipState,
  shipDamage,
  shipTurnStart,
  shipDestructionSave,
  shipPowerMove,
  shipMaxima,
  SHIP_STABLE,
  SHIP_DESTROYED,
  POWER_SPENT,
  type ShipState,
} from '@holotable/protocol';
import type { Game, Handler, Handlers } from './game.js';

export function spaceHandlers(game: Game) {
  const { send, broadcastAll, sheets, crew, ships, shipSummary, shipsMessage, broadcastRoleCards, partyNames } = game;

  // A feature's effect (F-069): "Motivating Diplomat" — the scholar and the allies the
  // GM ticked as within 10 feet get its bonus. The GM decides, because the app has no
  // map. Using it again first takes the old one off everyone: Critical Analysis is on
  // one target at a time.
  // A handout (F-071): the GM writes it, the log keeps it, and each screen gets the
  // list it may read — a note for one player never reaches another's phone.
  // The ship (F-060): the GM deals damage — shields first, then the hull — and
  // repairs; every screen sees it at once. Players do not write ship state: what
  // their stations do with it comes with space combat (F-063).
  const ship: Handler = ({ data, kind, socket, who, authorOf }) => {
    const parsed =
      kind === 'ship-damage' ? parseShipDamage(data)
        : kind === 'ship-set' ? parseShipSet(data)
          : kind === 'ship-turn' ? parseShipTurn(data)
            : kind === 'ship-destruction-save' ? parseShipDestructionSave(data)
              : parseShipPower(data);
    if (typeof parsed === 'string') {
      send(socket, { type: 'refused', reason: parsed });
      return;
    }
    const summary = shipSummary(parsed.ship);
    const now = ships.one(parsed.ship);
    if (summary === undefined || now === undefined) {
      send(socket, { type: 'refused', reason: `немає корабля «${parsed.ship}»` });
      return;
    }
    // The crew distributes and spends the power dice ("the crew determines how these
    // dice are distributed"); everything else about the ship is the GM's (F-063).
    const crewMember = who.character !== undefined && summary.crew.some((station) => station.character === who.character);
    if (who.role !== 'gm' && !(parsed.type === 'ship-power' && crewMember)) {
      send(socket, { type: 'refused', reason: parsed.type === 'ship-power' ? 'живлення розподіляє екіпаж цього корабля' : 'стан корабля міняє майстер' });
      return;
    }
    let changes: ShipState;
    let note: string;
    if (parsed.type === 'ship-damage') {
      const dealt = shipDamage(now, summary, parsed.amount, {
        ...(parsed.damageType === undefined ? {} : { type: parsed.damageType }),
        ...(parsed.attack === true ? { attack: true } : {}),
        ...(parsed.critical === true ? { critical: true } : {}),
        ...(parsed.disable === true ? { disable: true } : {}),
      });
      changes = dealt.changes;
      const kindText = parsed.damageType === undefined ? '' : ` (${parsed.damageType})`;
      note = [`шкода ${parsed.amount}${kindText}: щити −${dealt.shields}, корпус −${dealt.hull}`, ...dealt.outcome].join('; ');
    } else if (parsed.type === 'ship-turn') {
      const start = shipTurnStart(now, summary, parsed.regenerate, parsed.recovered);
      changes = start.changes;
      note = ['початок ходу корабля', ...start.outcome].join('; ');
      if (Object.keys(changes).length === 0) {
        send(socket, { type: 'refused', reason: `початок ходу: ${start.outcome.join(', ') || 'нічого не змінилось'}` });
        return;
      }
    } else if (parsed.type === 'ship-destruction-save') {
      const conditions = now.conditions ?? [];
      if (shipMaxima(summary, now).hull - (now.hullPointsLost ?? 0) > 0 || conditions.includes(SHIP_STABLE) || conditions.includes(SHIP_DESTROYED)) {
        send(socket, { type: 'refused', reason: 'кидок на руйнування — лише коли корпус 0 і корабель не стабільний' });
        return;
      }
      const save = shipDestructionSave(now, summary, parsed.roll);
      changes = save.changes;
      note = `кидок на руйнування ${parsed.roll}: ${save.outcome}`;
    } else if (parsed.type === 'ship-power') {
      const moved = shipPowerMove(now, summary, parsed.from, parsed.to);
      if (moved === null) {
        send(socket, { type: 'refused', reason: 'перекинути не можна: там немає кубика або тут немає місця' });
        return;
      }
      changes = moved;
      note = parsed.to === POWER_SPENT ? `живлення: витрачено з ${parsed.from}`
        : parsed.from === POWER_SPENT ? `живлення: повернуто в ${parsed.to}`
          : `живлення: ${parsed.from} → ${parsed.to}`;
    } else {
      const problem = checkShipState(parsed.changes, summary);
      if (problem !== null) {
        send(socket, { type: 'refused', reason: problem });
        return;
      }
      changes = parsed.changes;
      note = 'майстер';
    }
    const result = ships.apply(parsed.ship, changes, authorOf(), note);
    if (typeof result === 'string') {
      send(socket, { type: 'refused', reason: result });
      return;
    }
    broadcastAll(shipsMessage());
  };

  return {
    'ship-damage': ship,
    'ship-set': ship,
    'ship-turn': ship,
    'ship-destruction-save': ship,
    'ship-power': ship,
    // Stations (F-061): the GM seats people and frees seats; the player at a station
    // gets their card on their phone. Players do not seat themselves — at the table
    // it is the GM who says who flies and who shoots.
    'crew-set': ({ data, socket, who, authorOf }) => {
      const parsed = parseCrewSet(data);
      if (typeof parsed === 'string') {
        send(socket, { type: 'refused', reason: parsed });
        return;
      }
      if (who.role !== 'gm') {
        send(socket, { type: 'refused', reason: 'на станції садить майстер' });
        return;
      }
      if (parsed.character !== null && sheets[parsed.character] === undefined) {
        send(socket, { type: 'refused', reason: `немає такого персонажа «${parsed.character}»` });
        return;
      }
      const result = crew.seat(parsed.ship, parsed.deployment, parsed.character, authorOf(), partyNames());
      if (typeof result === 'string') {
        send(socket, { type: 'refused', reason: result });
        return;
      }
      broadcastAll(shipsMessage());
      broadcastRoleCards();
    },
  } satisfies Partial<Handlers>;
}
