// What stands around the party (F-072, F-085): the weather and the NPCs.
//
// Part of the table of handlers (F-196): see game.ts for what each of them is given.
import {
  parseNpcRemove,
  parseNpcSet,
  parseWeatherSet,
  parseWeatherRoll,
  rebaseNpc,
  itemKey,
  parseNpcUse,
  parseNpcUseUndo,
  inventoryOf,
} from '@holotable/protocol';
import { randomUUID } from 'node:crypto';
import { SceneNpcs } from '../npcs.js';
import type { Game, Handler, Handlers } from './game.js';

export function sceneHandlers(game: Game) {
  const { combat, send, publish, sheets, state, weatherChanged, homebrewItems, broadcastNpcs, npcs } = game;

  const npc: Handler = ({ data, kind, socket, who, authorOf }) => {
    if (who.role !== 'gm') {
      send(socket, { type: 'refused', reason: 'НПС сцени веде майстер' });
      return;
    }
    let result: ReturnType<SceneNpcs['set']>;
    if (kind === 'npc-set') {
      const put = parseNpcSet(data);
      if (typeof put === 'string') {
        result = put;
      } else {
        // Two GM screens, one NPC (F-090): apply what this screen changed to what is
        // true now. Without a base — an undo, or an NPC just arriving — write it whole.
        const now = npcs.get(put.npc.id);
        const record = put.base !== undefined && now !== undefined
          ? rebaseNpc(now, put.base, put.npc)
          : put.npc;
        result = npcs.set(authorOf(), record);
      }
    } else if (kind === 'npc-remove') {
      const off = parseNpcRemove(data);
      result = typeof off === 'string' ? off : npcs.remove(authorOf(), off.npc);
    } else {
      result = npcs.clear(authorOf());
    }
    if (typeof result === 'string') {
      send(socket, { type: 'refused', reason: result });
      return;
    }
    broadcastNpcs();
  };

  return {
    // Weather (F-086): the GM turns it, everyone sees it, and every sheet is computed
    // again — the numbers move for the whole party at once and move back when it ends.
    'weather-set': ({ data, socket, who, authorOf }) => {
      if (who.role !== 'gm') {
        send(socket, { type: 'refused', reason: 'погоду перемикає майстер' });
        return;
      }
      const wanted = parseWeatherSet(data);
      if (typeof wanted === 'string') {
        send(socket, { type: 'refused', reason: wanted });
        return;
      }
      if (game.weather === null) {
        send(socket, { type: 'refused', reason: 'погода ще не готова' });
        return;
      }
      const turned = game.weather.set(authorOf(), wanted.weather);
      if (typeof turned === 'string') {
        send(socket, { type: 'refused', reason: turned });
        return;
      }
      weatherChanged();
    },

    // The weather's timer (F-072): the dice are the owner's home rule, and the GM
    // rolls them at the table — the app only applies what the number means and keeps
    // the line in the log, so the table can see why the sky turned.
    'weather-roll': ({ data, socket, who, authorOf }) => {
      if (who.role !== 'gm') {
        send(socket, { type: 'refused', reason: 'за погоду кидає майстер' });
        return;
      }
      const rolled = parseWeatherRoll(data);
      if (typeof rolled === 'string') {
        send(socket, { type: 'refused', reason: rolled });
        return;
      }
      if (game.weather === null) {
        send(socket, { type: 'refused', reason: 'погода ще не готова' });
        return;
      }
      const done = game.weather.roll(authorOf(), rolled.why, rolled.value, combat.view()?.round ?? null);
      if (typeof done === 'string') {
        send(socket, { type: 'refused', reason: done });
        return;
      }
      weatherChanged();
    },

    // The scene's NPCs (F-085): the GM's alone to add, change and send away. A player
    // gets the names of those the GM has shown, and nothing else.
    // A thing used on an NPC (F-106): one less of it for the character, and a modifier
    // on the NPC that says who and what — without a number, which is the GM's call.
    'npc-use': ({ data, socket, who, authorOf }) => {
      const use = parseNpcUse(data);
      if (typeof use === 'string') {
        send(socket, { type: 'refused', reason: use });
        return;
      }
      if (who.role === 'player' && who.character !== use.character) {
        send(socket, { type: 'refused', reason: 'річ використовує її власник або майстер' });
        return;
      }
      const npc = npcs.get(use.npc);
      if (npc === undefined || (who.role === 'player' && !npc.shown)) {
        send(socket, { type: 'refused', reason: 'такого НПС у сцені немає' });
        return;
      }
      const now = state.one(use.character) ?? {};
      const used = (now.holotableItemsUsed ?? {}) as Record<string, number>;
      const row = inventoryOf(sheets[use.character]?.equipment ?? [], homebrewItems[use.character] ?? [], now.holotableItemsAdded, used)
        .find((r) => r.key === itemKey(use.item));
      if (row === undefined || row.left === 0) {
        send(socket, { type: 'refused', reason: row === undefined ? `у листі немає «${use.item}»` : `«${row.name}» закінчився` });
        return;
      }
      const spent = state.apply(use.character, { holotableItemsUsed: { ...used, [row.key]: (used[row.key] ?? 0) + 1 } }, authorOf(), `«${row.name}» — на ${npc.name}`);
      if (typeof spent === 'string') {
        send(socket, { type: 'refused', reason: spent });
        return;
      }
      publish(spent);
      const put = npcs.set(authorOf(), {
        ...npc,
        modifiers: [...npc.modifiers, { id: randomUUID().slice(0, 12), source: row.name.slice(0, 60), target: 'all', by: use.character, item: row.name }],
      });
      if (typeof put !== 'string') broadcastNpcs();
    },

    'npc-use-undo': ({ data, socket, who, authorOf }) => {
      if (who.role !== 'gm') {
        send(socket, { type: 'refused', reason: 'скасовує майстер' });
        return;
      }
      const back = parseNpcUseUndo(data);
      if (typeof back === 'string') {
        send(socket, { type: 'refused', reason: back });
        return;
      }
      const npc = npcs.get(back.npc);
      const modifier = npc?.modifiers.find((m) => m.id === back.modifier);
      if (npc === undefined || modifier === undefined || modifier.by === undefined || modifier.item === undefined) {
        send(socket, { type: 'refused', reason: 'такого модифікатора немає' });
        return;
      }
      const put = npcs.set(authorOf(), { ...npc, modifiers: npc.modifiers.filter((m) => m.id !== modifier.id) });
      if (typeof put === 'string') {
        send(socket, { type: 'refused', reason: put });
        return;
      }
      broadcastNpcs();
      // The thing comes back to whoever used it.
      const now = state.one(modifier.by) ?? {};
      const used = (now.holotableItemsUsed ?? {}) as Record<string, number>;
      const key = itemKey(modifier.item);
      if ((used[key] ?? 0) > 0) {
        const returned = state.apply(modifier.by, { holotableItemsUsed: { ...used, [key]: (used[key] ?? 0) - 1 } }, authorOf(), `скасовано: «${modifier.item}» на ${npc.name} — повернуто`);
        if (typeof returned !== 'string') publish(returned);
      }
    },

    'npc-set': npc,
    'npc-remove': npc,
    'npcs-clear': npc,
  } satisfies Partial<Handlers>;
}
