// The fight (F-054…F-059, F-183): its start, turns and end, the enemies, the rolls.
//
// Part of the table of handlers (F-196): see game.ts for what each of them is given.
import {
  parseCombatRoll,
  parseCombatTurn,
  parseCombatEnd,
  parseEnemiesAdd,
  parseEnemyDamage,
  parseEnemyRemove,
  parseEnemyConditions,
  parseEnemyEffects,
  parseAttackRoll,
  parseDeathSave,
  deathSaveOutcome,
  deathSavesOf,
  DEATH_SAVES_LIMIT,
  type CharacterState,
  parseCountsSet,
  effectsAfter,
  effectsAtRound,
  itemKey,
  parseThrowItem,
  inventoryOf,
  parseCombatNote,
  parseCombatStart,
  parseEnemyShipsAdd,
} from '@holotable/protocol';
import { CombatTracker } from '../combat.js';
import { summarizeFights } from '../summary.js';
import { saveTable } from '../table.js';
import type { Game, Handler, Handlers } from './game.js';

export function combatHandlers(game: Game) {
  const { broadcastCombat, combat, send, broadcastAll, compendium, effectsOf, log, publish, sheets, state, weatherChanged, table, tableDir, homebrewItems, nextTurnOf, ownerOf } = game;

  // The fight (F-054). The GM runs it: starts it, moves the turn, ends it. A roll is
  // the one thing a player sends, and only for their own character — with the GM
  // able to type it for whoever is not at the table.
  const fight: Handler = ({ data, kind, socket, who, authorOf }) => {
    if (who.role !== 'gm') {
      send(socket, { type: 'refused', reason: 'бій веде майстер' });
      return;
    }
    let result: ReturnType<CombatTracker['move']>;
    if (kind === 'combat-start') {
      const begin = parseCombatStart(data);
      if (typeof begin === 'string') {
        send(socket, { type: 'refused', reason: begin });
        return;
      }
      result = combat.start(authorOf(), state.party(), begin.space === true);
    } else if (kind === 'combat-end') {
      const ending = parseCombatEnd(data);
      if (typeof ending === 'string') {
        send(socket, { type: 'refused', reason: ending });
        return;
      }
      // The conditions the GM ticked come off first, each as an ordinary change with
      // its own line in the feed — and its own undo (F-059).
      const byCharacter = new Map<string, string[]>();
      for (const c of ending.clear ?? []) byCharacter.set(c.character, [...(byCharacter.get(c.character) ?? []), c.condition]);
      for (const [slug, off] of byCharacter) {
        const now = state.one(slug);
        const list = Array.isArray(now?.conditions) ? (now.conditions as string[]) : [];
        const left = list.filter((c) => !off.includes(c));
        if (left.length === list.length) continue;
        const changed = state.apply(slug, { conditions: left }, authorOf(), 'кінець бою');
        if (typeof changed !== 'string') publish(changed);
      }
      // Effects that last until the end of the fight end with it (F-065).
      for (const slug of state.party()) {
        const list = effectsOf(slug);
        const after = effectsAfter(list, 'fight');
        if (after.length === list.length) continue;
        const changed = state.apply(slug, { holotableEffects: after }, authorOf(), 'кінець бою');
        if (typeof changed !== 'string') publish(changed);
      }
      result = combat.end(authorOf());
      // A queued switch nobody will see is dropped out loud (F-072).
      if (typeof result !== 'string' && game.weather?.clearQueue(authorOf(), 'кінець бою') != null) weatherChanged();
      if (typeof result !== 'string') {
        const fights = summarizeFights(log.read().events, log.read().combat, sheets, compendium);
        const last = fights.at(-1);
        if (last !== undefined) broadcastAll({ type: 'fight-summary', summary: last });
      }
    } else {
      const turn = parseCombatTurn(data);
      if (typeof turn === 'string') {
        send(socket, { type: 'refused', reason: turn });
        return;
      }
      result = combat.move(authorOf(), turn.direction);
      // A new round may end effects counted in rounds (F-067) — "a stimulant for 5 rounds".
      const view = combat.view();
      const round = view?.round;
      if (typeof result !== 'string' && round !== undefined) {
        for (const slug of state.party()) {
          const list = effectsOf(slug);
          const after = effectsAtRound(list, round, view?.turn ?? null);
          if (after.length === list.length) continue;
          const changed = state.apply(slug, { holotableEffects: after }, { kind: 'system', id: 'system' }, `ефект скінчився: раунд ${round}`);
          if (typeof changed !== 'string') publish(changed);
        }
        // The same for the enemies (F-084): their effects run on the same clock.
        combat.expireEffects({ kind: 'system', id: 'system' }, round, view?.turn ?? null);
        // And the game.weather the dice queued for this round turns now (F-072): the GM
        // rolled it a round ago and should not have to remember it mid-fight.
        if (game.weather?.roundStarted({ kind: 'system', id: 'system' }, round) != null) weatherChanged();
      }
    }
    if (typeof result === 'string') {
      send(socket, { type: 'refused', reason: result });
      return;
    }
    broadcastCombat();
  };

  const enemies: Handler = ({ data, kind, socket, who, authorOf }) => {
    if (who.role !== 'gm') {
      send(socket, { type: 'refused', reason: 'ворогами керує майстер' });
      return;
    }
    let result: ReturnType<CombatTracker['damage']>;
    if (kind === 'enemies-add') {
      const add = parseEnemiesAdd(data);
      result = typeof add === 'string' ? add : combat.addEnemies(authorOf(), add.monster, add.count, add.hp, add.own);
    } else if (kind === 'enemy-ships-add') {
      // Enemy ships, generated by the book (F-124).
      const add = parseEnemyShipsAdd(data);
      result = typeof add === 'string' ? add : combat.addEnemyShips(authorOf(), add.size, add.tier, add.count, add.name);
    } else if (kind === 'enemy-effects') {
      // An effect on an enemy learns the round it ends at, exactly as a character's
      // does (F-067, F-074): the creature's own next turn settles "until next turn".
      const put = parseEnemyEffects(data);
      if (typeof put === 'string') {
        result = put;
      } else {
        const round = combat.view()?.round;
        const next = nextTurnOf(put.enemy);
        const effects = round === undefined ? put.effects : put.effects.map((e) => {
          if (e.endsAtRound !== undefined) return e;
          if (e.until === 'rounds') return { ...e, endsAtRound: round + (e.rounds ?? 1) };
          if (e.until === 'next-turn' && next !== undefined) return { ...e, endsAtRound: next.round, endsOnTurnOf: next.of };
          return e;
        });
        result = combat.setEffects(authorOf(), put.enemy, effects);
      }
    } else if (kind === 'enemy-conditions') {
      const set = parseEnemyConditions(data);
      result = typeof set === 'string' ? set : combat.setConditions(authorOf(), set.enemy, set.conditions);
    } else if (kind === 'enemy-damage') {
      const hit = parseEnemyDamage(data);
      result = typeof hit === 'string' ? hit : combat.damage(authorOf(), hit.enemy, hit.amount);
    } else {
      const off = parseEnemyRemove(data);
      result = typeof off === 'string' ? off : combat.removeEnemy(authorOf(), off.enemy);
    }
    if (typeof result === 'string') {
      send(socket, { type: 'refused', reason: result });
      return;
    }
    broadcastCombat();
  };

  return {
    // What happened on a turn that left no trace (F-183): the GM's own words, after
    // the fact. The app never guesses them (ADR 0007).
    'combat-note': ({ data, socket, who, authorOf }) => {
      if (who.role !== 'gm') {
        send(socket, { type: 'refused', reason: 'записує хід майстер' });
        return;
      }
      const note = parseCombatNote(data);
      if (typeof note === 'string') {
        send(socket, { type: 'refused', reason: note });
        return;
      }
      const written = combat.note(authorOf(), note.turn, note.round, note.what);
      if (typeof written === 'string') {
        send(socket, { type: 'refused', reason: written });
        return;
      }
      broadcastCombat();
    },

    'combat-start': fight,
    'combat-turn': fight,
    'combat-end': fight,
    // Who counts for whom (F-064). The GM decides it, everyone is told, and the fight
    // is re-sent because every fighter carries their own answer to this question.
    'counts-set': ({ data, socket, who }) => {
      if (who.role !== 'gm') {
        send(socket, { type: 'refused', reason: 'перемикає майстер' });
        return;
      }
      const wanted = parseCountsSet(data);
      if (typeof wanted === 'string') {
        send(socket, { type: 'refused', reason: wanted });
        return;
      }
      if (state.one(wanted.character) === undefined) {
        send(socket, { type: 'refused', reason: 'немає такого персонажа' });
        return;
      }
      const next = { ...table.counts, [wanted.character]: wanted.who };
      try {
        saveTable(tableDir, next);
      } catch (error) {
        send(socket, { type: 'refused', reason: `не записалось: ${(error as Error).message}` });
        return;
      }
      table.counts = next;
      broadcastAll({ type: 'counts', counts: next });
      broadcastCombat();
    },

    'enemies-add': enemies,
    'enemy-damage': enemies,
    'enemy-remove': enemies,
    'enemy-conditions': enemies,
    'enemy-effects': enemies,
    'enemy-ships-add': enemies,
    // The phone's turn (F-057): an attack roll and "turn over". A player for their own
    // character only; the GM for anyone.
    'attack-roll': ({ data, socket, who, authorOf }) => {
      const parsed = parseAttackRoll(data);
      if (typeof parsed === 'string') {
        send(socket, { type: 'refused', reason: parsed });
        return;
      }
      if (who.role === 'player' && who.character !== parsed.character) {
        send(socket, { type: 'refused', reason: 'атакує власник персонажа або майстер' });
        return;
      }
      const done = combat.attackRoll(authorOf(), parsed.character, parsed.weapon, parsed.roll, parsed.said);
      if (typeof done === 'string') {
        send(socket, { type: 'refused', reason: done });
        return;
      }
      broadcastCombat();
    },

    'combat-roll': ({ data, socket, who, authorOf }) => {
      const parsed = parseCombatRoll(data);
      if (typeof parsed === 'string') {
        send(socket, { type: 'refused', reason: parsed });
        return;
      }
      if (who.role === 'player' && combat.hasEnemy(parsed.character)) {
        send(socket, { type: 'refused', reason: 'за ворога кидає майстер' });
        return;
      }
      if (who.role === 'player' && who.character !== parsed.character && ownerOf(parsed.character) !== who.character) {
        send(socket, { type: 'refused', reason: 'ініціативу кидає власник персонажа або майстер' });
        return;
      }
      const rolled = combat.roll(authorOf(), parsed.character, parsed.roll, parsed.said);
      if (typeof rolled === 'string') {
        send(socket, { type: 'refused', reason: rolled });
        return;
      }
      broadcastCombat();
    },

    'turn-done': ({ socket, who, authorOf }) => {
      const done = combat.turnDone(authorOf(), who.role === 'player' ? who.character : undefined);
      if (typeof done === 'string') {
        send(socket, { type: 'refused', reason: done });
        return;
      }
      broadcastCombat();
    },

    'death-save': ({ data, socket, who, authorOf }) => {
      const save = parseDeathSave(data);
      if (typeof save === 'string') {
        send(socket, { type: 'refused', reason: save });
        return;
      }
      if (who.role === 'player' && who.character !== save.character) {
        send(socket, { type: 'refused', reason: 'рятівний кидає власник персонажа або майстер' });
        return;
      }
      const current = state.one(save.character);
      const max = sheets[save.character]?.maxHitPoints;
      if (current === undefined || max === undefined) {
        send(socket, { type: 'refused', reason: 'немає такого персонажа' });
        return;
      }
      const lost = typeof current.hitPointsLost === 'number' ? current.hitPointsLost : 0;
      if (max - lost > 0) {
        send(socket, { type: 'refused', reason: 'персонаж при тямі — рятівні не потрібні' });
        return;
      }
      const marks = deathSavesOf(current);
      if (marks.failures >= DEATH_SAVES_LIMIT || marks.successes >= DEATH_SAVES_LIMIT) {
        send(socket, { type: 'refused', reason: 'рятівні вже скінчились — тепер вирішує майстер' });
        return;
      }
      const outcome = deathSaveOutcome(save.roll);
      const changes: CharacterState =
        outcome === 'revive'
          ? { hitPointsLost: max - 1, deathSaves: { successes: 0, failures: 0 } }
          : {
              deathSaves: {
                successes: marks.successes + (outcome === 'success' ? 1 : 0),
                failures: Math.min(DEATH_SAVES_LIMIT, marks.failures + (outcome === 'failure' ? 1 : outcome === 'double-failure' ? 2 : 0)),
              },
            };
      const words = { success: 'успіх', failure: 'провал', 'double-failure': 'два провали (1 на кубику)', revive: '20 — встає з 1 ХП' }[outcome];
      const event = state.apply(save.character, changes, authorOf(), `рятівний від смерті: ${save.roll} — ${words}`);
      if (typeof event === 'string') {
        send(socket, { type: 'refused', reason: event });
        return;
      }
      publish(event);
    },

    // Enemies from the bestiary (F-055): the GM's alone to bring in, hurt and send off.
    // A thing thrown at the enemy (F-149): a grenade, a detonator. The player spends
    // it like any other consumable (F-098, F-104) and types the sum they rolled; the
    // app carries that number and the item's own line to the GM, who decides who it
    // caught. Nothing is worked out here and nobody takes damage by itself (ADR 0007).
    'throw-item': ({ data, socket, who, authorOf }) => {
      const thrown = parseThrowItem(data);
      if (typeof thrown === 'string') {
        send(socket, { type: 'refused', reason: thrown });
        return;
      }
      if (who.role === 'player' && who.character !== thrown.character) {
        send(socket, { type: 'refused', reason: 'кидає власник предмета або майстер' });
        return;
      }
      // The description comes from the file, not from the sheet: a grenade the GM
      // handed over mid-fight (F-104) is not on anyone's sheet yet, and it still flies.
      const known = game.homebrew.items.get(itemKey(thrown.item));
      if (known?.throw === undefined) {
        send(socket, { type: 'refused', reason: `«${thrown.item}» не кидають — у предмета немає опису кидка` });
        return;
      }
      const now = state.one(thrown.character);
      if (now === undefined) {
        send(socket, { type: 'refused', reason: 'немає такого персонажа' });
        return;
      }
      const usedNow = (now.holotableItemsUsed ?? {}) as Record<string, number>;
      const addedNow = (now.holotableItemsAdded ?? {}) as Record<string, number>;
      const row = inventoryOf(sheets[thrown.character]?.equipment ?? [], homebrewItems[thrown.character] ?? [], addedNow, usedNow)
        .find((one) => one.key === itemKey(thrown.item));
      if (row === undefined || row.left === 0) {
        send(socket, { type: 'refused', reason: `«${known.name}» закінчився` });
        return;
      }
      const written = combat.throwItem(authorOf(), thrown.character, known.name, thrown.total, known.throw);
      if (typeof written === 'string') {
        send(socket, { type: 'refused', reason: written });
        return;
      }
      // The fight knows about it; now it leaves the inventory, like every consumable.
      const spent = state.apply(
        thrown.character,
        { holotableItemsUsed: { ...usedNow, [row.key]: (usedNow[row.key] ?? 0) + 1 } },
        authorOf(),
        `кинуто «${known.name}»: ${String(thrown.total)}`,
      );
      if (typeof spent !== 'string') publish(spent);
      broadcastCombat();
    },

    // The GM has dealt with the throw: the note comes off the table (F-149).
    'throw-done': ({ socket, who, authorOf }) => {
      if (who.role !== 'gm') {
        send(socket, { type: 'refused', reason: 'кидок закриває майстер' });
        return;
      }
      const done = combat.throwDone(authorOf());
      if (typeof done === 'string') {
        send(socket, { type: 'refused', reason: done });
        return;
      }
      broadcastCombat();
    },
  } satisfies Partial<Handlers>;
}
