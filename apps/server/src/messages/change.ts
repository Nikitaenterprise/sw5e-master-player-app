// One change of a character's state — the message every button on a sheet sends (F-019, F-045).
//
// Part of the table of handlers (F-196): see game.ts for what each of them is given.
import { parseIntent, deathSavesOf, type Author, type HolotableEffect, rebase, creditsOf } from '@holotable/protocol';
import { checkHitDice, checkFeatureUses } from '../sheets.js';
import type { Game, Handlers } from './game.js';

export function changeHandlers(game: Game) {
  const { combat, send, publish, sheets, state, nextTurnOf, ownerOf } = game;

  return {
    intent: ({ data, socket, who }) => {
    const intent = parseIntent(data);
    if (typeof intent === 'string') {
      send(socket, { type: 'refused', reason: intent });
      return;
    }

    if (state.one(intent.character) === undefined) {
      send(socket, { type: 'refused', reason: `немає персонажа «${intent.character}»` });
      return;
    }

    // A resend of something already applied: just confirm it, change nothing.
    if (intent.id !== undefined && state.seen(intent.id)) {
      send(socket, { type: 'ack', intent: intent.id });
      return;
    }
    const done = (): void => {
      if (intent.id === undefined) return;
      state.remember(intent.id);
      send(socket, { type: 'ack', intent: intent.id });
    };
    const refuse = (reason: string): void => {
      send(socket, { type: 'refused', reason });
      done();
    };

    // Rights: a player changes only their own character, the GM changes any.
    // Checked on the server, because the client cannot be trusted even among friends.
    if (who.role === 'player') {
      if (who.character === undefined) {
        refuse('ти підключився без персонажа');
        return;
      }
      // A companion belongs to its owner's player (F-039).
      if (who.character !== intent.character && ownerOf(intent.character) !== who.character) {
        refuse(`це не твій персонаж: ти ${who.character}, а зміна для ${intent.character}`);
        return;
      }
      // Effects come from the GM or from using an item — never typed in by a player (F-067).
      if (intent.changes.holotableEffects !== undefined || intent.changes.holotableItemsUsed !== undefined) {
        refuse('ефекти накладає майстер; свій предмет — кнопкою «використати»');
        return;
      }
      // Things are given by the GM; a player uses theirs up through "use" (F-104).
      if (intent.changes.holotableItemsAdded !== undefined) {
        refuse('речі додає майстер');
        return;
      }
      // Credits too: the GM gives and takes them (F-159).
      if (intent.changes.holotableCreditsGiven !== undefined || intent.changes.holotableCreditsTaken !== undefined) {
        refuse('кредити видає й забирає майстер');
        return;
      }
      // Alignment is the GM's call, for deeds and powers (F-115, the book's variant rule).
      if (intent.changes.holotableAlignment !== undefined) {
        refuse('схильність виставляє майстер');
        return;
      }
      // Inspiration is the GM's to give; the player only spends it (F-097).
      if (intent.changes.hasInspiration === true) {
        refuse('натхнення дає майстер');
        return;
      }
    }

    // What the person pressed is a difference from what they saw. Apply that
    // difference to what is true now (F-045).
    const current = state.one(intent.character);
    const changes =
      intent.base === undefined || current === undefined
        ? intent.changes
        : rebase(current, intent.base, intent.changes);

    // Nobody takes credits a character does not have (F-159).
    if (changes.holotableCreditsTaken !== undefined || changes.holotableCreditsGiven !== undefined) {
      const after = { ...(current ?? {}), ...changes };
      const sheetCredits = sheets[intent.character]?.credits ?? 0;
      const given = typeof after.holotableCreditsGiven === 'number' ? after.holotableCreditsGiven : 0;
      const taken = typeof after.holotableCreditsTaken === 'number' ? after.holotableCreditsTaken : 0;
      if (sheetCredits + given - taken < 0) {
        refuse(`стільки кредитів немає: у персонажа ${String(creditsOf(sheetCredits, current ?? {}))}`);
        return;
      }
    }

    // Below zero there is nothing (F-095): damage past the maximum is cut off, so a
    // character at 0 stays at 0 and the sheet never shows a negative number.
    const maxHp = sheets[intent.character]?.maxHitPoints;
    if (maxHp !== undefined && typeof changes.hitPointsLost === 'number' && changes.hitPointsLost > maxHp) {
      changes.hitPointsLost = maxHp;
    }

    // Healed from 0 by any amount: the death saving throws start over — in the same
    // event, so an undo puts the marks back together with the hit points (F-058).
    if (current !== undefined && maxHp !== undefined && typeof changes.hitPointsLost === 'number'
      && changes.hitPointsLost < maxHp && changes.deathSaves === undefined) {
      const marks = deathSavesOf(current);
      if (marks.successes > 0 || marks.failures > 0) changes.deathSaves = { successes: 0, failures: 0 };
    }

    // An effect for some rounds put on during a fight learns the round it ends at (F-067).
    const round = combat.view()?.round;
    if (Array.isArray(changes.holotableEffects) && round !== undefined) {
      const next = nextTurnOf(intent.character);
      changes.holotableEffects = (changes.holotableEffects as HolotableEffect[]).map((e) => {
        if (e.endsAtRound !== undefined) return e;
        if (e.until === 'rounds') return { ...e, endsAtRound: round + (e.rounds ?? 1) };
        if (e.until === 'next-turn' && next !== undefined) return { ...e, endsAtRound: next.round, endsOnTurnOf: next.of };
        return e;
      });
    }

    if (changes.hitDiceUsed !== undefined) {
      const problem = checkHitDice(sheets[intent.character], changes.hitDiceUsed as Record<string, number>);
      if (problem !== null) {
        refuse(problem);
        return;
      }
    }

    // A counted feature cannot be spent past the book's number (F-174), from either screen.
    if (changes.holotableFeatureUses !== undefined) {
      const problem = checkFeatureUses(sheets[intent.character], changes.holotableFeatureUses as Record<string, number>);
      if (problem !== null) {
        refuse(problem);
        return;
      }
    }

    const author: Author = {
      kind: who.role === 'gm' ? 'gm' : 'player',
      id: who.id,
      ...(who.character === undefined ? {} : { character: who.character }),
    };

    const result = state.apply(intent.character, changes, author, intent.note, intent.id);
    if (typeof result === 'string') {
      refuse(result);
      return;
    }

    publish(result);
    done();
    },
  } satisfies Partial<Handlers>;
}
