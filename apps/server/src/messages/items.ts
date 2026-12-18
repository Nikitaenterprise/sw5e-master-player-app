// Things and features in somebody's hands (F-066…F-068, F-104, F-174).
//
// Part of the table of handlers (F-196): see game.ts for what each of them is given.
import {
  type CharacterState,
  itemKey,
  itemsLeft,
  parseUseItem,
  parseDropItem,
  parseHomebrewSet,
  parseUseFeature,
  spendFeature,
  effectsFrom,
  featureSource,
  inventoryOf,
} from '@holotable/protocol';
import { randomUUID } from 'node:crypto';
import { saveHomebrewItem } from '../homebrew.js';
import type { Game, Handlers } from './game.js';

export function itemsHandlers(game: Game) {
  const { combat, send, broadcastAll, effectsOf, publish, sheets, state, homebrewItems, nextTurnOf, connected, homebrewDir, homebrewFileMessage, matchHomebrew, readHomebrew, refreshParts } = game;

  return {
    'use-item': ({ data, socket, who, authorOf }) => {
      const use = parseUseItem(data);
      if (typeof use === 'string') {
        send(socket, { type: 'refused', reason: use });
        return;
      }
      if (who.role === 'player' && who.character !== use.character) {
        send(socket, { type: 'refused', reason: 'предмет використовує його власник або майстер' });
        return;
      }
      const spend = use.spend ?? true;
      if (!spend && who.role !== 'gm') {
        send(socket, { type: 'refused', reason: 'накласти, не витрачаючи, може лише майстер' });
        return;
      }
      const now = state.one(use.character);
      if (now === undefined) {
        send(socket, { type: 'refused', reason: 'немає такого персонажа' });
        return;
      }
      // Whatever the GM added counts as carried (F-104).
      const added = (now.holotableItemsAdded ?? {}) as Record<string, number>;
      const addedOf = (name: string): number =>
        Object.entries(added).reduce((sum, [k, v]) => sum + (itemKey(k) === itemKey(name) ? v : 0), 0);
      const used = (now.holotableItemsUsed ?? {}) as Record<string, number>;
      const homebrewItem = homebrewItems[use.character]?.find((i) => itemKey(i.name) === itemKey(use.item));
      if (homebrewItem === undefined) {
        // A plain thing from the inventory — a medpac (F-104): one less of it, no effects.
        const row = inventoryOf(sheets[use.character]?.equipment ?? [], [], added, used).find((r) => r.key === itemKey(use.item));
        if (row === undefined || !spend) {
          send(socket, { type: 'refused', reason: `у листі немає «${use.item}»` });
          return;
        }
        if (row.left === 0) {
          send(socket, { type: 'refused', reason: `«${row.name}» закінчився` });
          return;
        }
        const spent = state.apply(use.character, { holotableItemsUsed: { ...used, [row.key]: (used[row.key] ?? 0) + 1 } }, authorOf(), `використано «${row.name}»`);
        if (typeof spent === 'string') {
          send(socket, { type: 'refused', reason: spent });
          return;
        }
        publish(spent);
        return;
      }
      const item = { ...homebrewItem, quantity: homebrewItem.quantity + addedOf(homebrewItem.name) };
      // A thing with no effect has nothing to put on (F-152): a grenade is thrown, not
      // used; a part works by hand, and its note says what to do instead.
      if (item.effects.length === 0) {
        const reason = item.throw !== undefined ? `«${item.name}» кидають — кнопка «кинути»`
          : item.note !== '' ? `«${item.name}» діє руками: ${item.note}` : `«${item.name}» нічого не накладає`;
        send(socket, { type: 'refused', reason });
        return;
      }
      if (spend && item.consumable && itemsLeft(item, used) === 0) {
        send(socket, { type: 'refused', reason: `«${item.name}» закінчився` });
        return;
      }
      const effects = [
        ...effectsOf(use.character),
        ...effectsFrom(item.name, item.effects, combat.view()?.round ?? null, () => randomUUID(), nextTurnOf(use.character)),
      ];
      const changes: CharacterState = { holotableEffects: effects };
      if (spend && item.consumable) changes.holotableItemsUsed = { ...used, [itemKey(item.name)]: (used[itemKey(item.name)] ?? 0) + 1 };
      const changed = state.apply(use.character, changes, authorOf(), `${spend ? 'використано' : 'накладено'}: ${item.name}`);
      if (typeof changed === 'string') {
        send(socket, { type: 'refused', reason: changed });
        return;
      }
      publish(changed);
    },

    // A death saving throw (F-058): the owner or the GM, only at 0 hit points. The book
    // decides what it does; the GM decides what three failures mean.
    // Using a homebrew item (F-067): one less of it, and its effects on — in one event,
    // written together or not at all. The player uses their own; the GM may use anyone's,
    // or put an item's effects on without using one up.
    'drop-item': ({ data, socket, who, authorOf }) => {
      const drop = parseDropItem(data);
      if (typeof drop === 'string') {
        send(socket, { type: 'refused', reason: drop });
        return;
      }
      if (who.role === 'player' && who.character !== drop.character) {
        send(socket, { type: 'refused', reason: 'викинути річ може лише її власник або майстер' });
        return;
      }
      const now = state.one(drop.character);
      if (now === undefined) {
        send(socket, { type: 'refused', reason: 'немає такого персонажа' });
        return;
      }
      const used = (now.holotableItemsUsed ?? {}) as Record<string, number>;
      const row = inventoryOf(sheets[drop.character]?.equipment ?? [], homebrewItems[drop.character] ?? [], now.holotableItemsAdded, used)
        .find((r) => r.key === itemKey(drop.item));
      if (row === undefined || row.left === 0) {
        send(socket, { type: 'refused', reason: `«${drop.item.trim()}» немає` });
        return;
      }
      if (drop.count > row.left) {
        send(socket, { type: 'refused', reason: `стільки «${row.name}» немає: є ${String(row.left)}` });
        return;
      }
      const gone = state.apply(drop.character, { holotableItemsUsed: { ...used, [row.key]: (used[row.key] ?? 0) + drop.count } }, authorOf(), `викинуто «${row.name}» ×${String(drop.count)}`);
      if (typeof gone === 'string') {
        send(socket, { type: 'refused', reason: gone });
        return;
      }
      publish(gone);
    },

    'use-feature': ({ data, socket, who, authorOf }) => {
      if (who.role !== 'gm') {
        send(socket, { type: 'refused', reason: 'здібність накладає майстер' });
        return;
      }
      const use = parseUseFeature(data);
      if (typeof use === 'string') {
        send(socket, { type: 'refused', reason: use });
        return;
      }
      const owner = sheets[use.character];
      const feature = owner?.featureEffects?.find((f) => f.feature === use.feature);
      if (owner === undefined || feature === undefined) {
        send(socket, { type: 'refused', reason: `у листі немає здібності «${use.feature}» з ефектом` });
        return;
      }
      const party = state.party();
      const strangers = use.allies.filter((a) => !party.includes(a) || a === use.character);
      if (strangers.length > 0 || (!feature.allies && use.allies.length > 0)) {
        send(socket, { type: 'refused', reason: 'союзники — лише інші члени партії, і лише для здібності, що діє на них' });
        return;
      }
      // A feature the books count (F-174) is counted exactly once — here, where its
      // effects go on, because that is the press the table already makes. The player's
      // own panel only counts the features that give no effect at all.
      const counted = (owner.limitedFeatures ?? []).find((f) => f.name === use.feature);
      if (counted !== undefined) {
        const spent = spendFeature(counted, state.one(use.character) ?? {});
        if (typeof spent === 'string') {
          send(socket, { type: 'refused', reason: spent });
          return;
        }
        const written = state.apply(use.character, spent.changes, authorOf(), spent.note);
        if (typeof written === 'string') {
          send(socket, { type: 'refused', reason: written });
          return;
        }
        publish(written);
      }
      const source = featureSource(feature.feature, owner.name);
      const targets = new Set([use.character, ...use.allies]);
      const round = combat.view()?.round ?? null;
      for (const slug of party) {
        const before = effectsOf(slug);
        const kept = before.filter((e) => e.source !== source);
        const after = targets.has(slug) ? [...kept, ...effectsFrom(source, feature.effects, round, () => randomUUID(), nextTurnOf(use.character))] : kept;
        if (JSON.stringify(after) === JSON.stringify(before)) continue;
        const changed = state.apply(slug, { holotableEffects: after }, authorOf(), `${feature.feature}: ${owner.name}`);
        if (typeof changed !== 'string') publish(changed);
      }
    },

    // The item editor (F-068): the GM writes one item, everyone's screens get the new
    // list at once — no restart. Effects already on someone stay until they end.
    'homebrew-set': ({ data, socket, who }) => {
      if (who.role !== 'gm') {
        send(socket, { type: 'refused', reason: 'предмети править майстер' });
        return;
      }
      const edit = parseHomebrewSet(data);
      if (typeof edit === 'string') {
        send(socket, { type: 'refused', reason: edit });
        return;
      }
      let problem: string | null;
      try {
        problem = saveHomebrewItem(homebrewDir, edit.name, edit.def);
      } catch (error) {
        problem = `предмети не записались: ${(error as Error).message}`;
      }
      if (problem !== null) {
        send(socket, { type: 'refused', reason: problem });
        return;
      }
      game.homebrew = readHomebrew();
      matchHomebrew();
      // A part described by a game.homebrew item now gives what the item says (F-088).
      refreshParts();
      broadcastAll({ type: 'sheets', sheets });
      broadcastAll({ type: 'homebrew', items: homebrewItems, problems: game.homebrew.problems });
      for (const c of connected.values()) if (c.role === 'gm') send(c.socket, homebrewFileMessage());
    },
  } satisfies Partial<Handlers>;
}
