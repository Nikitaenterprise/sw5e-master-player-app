// The evening itself: rests, closing the session, the glossary (F-023, F-024, F-033).
//
// Part of the table of handlers (F-196): see game.ts for what each of them is given.
import { parseRest, type Author, sessionCommitMessage, parseGlossarySet } from '@holotable/protocol';
import { restSummary } from '../../../../packages/engine/src/rest.js';
import { SKILLS } from '../../../../packages/engine/src/skills.js';
import { commitState } from '../git.js';
import { saveGlossary } from '../glossary.js';
import { writeSessionBundle } from '../handoff.js';
import { applyRest } from '../sheets.js';
import { buildTermIndex, searchCatalog } from '../termIndex.js';
import type { Game, Handlers } from './game.js';

/** Said to the GM when the demo's session is closed: nothing went to git, on purpose. */
export const DEMO_NOT_SAVED = 'це демо — у git не зберігається, справжні сесії не зачеплені';

export function sessionHandlers(game: Game) {
  const { send, broadcastAll, compendium, log, publish, sheets, state, weatherChanged, restPlans, broadcastNpcs, demo, npcs, repoDir, stateDir, catalog, glossary, connected } = game;

  return {
    // A rest is one announcement at the table, so it is one message for the whole
    // party — and only the GM gets to make it.
    rest: ({ data, socket, who }) => {
      const rest = parseRest(data);
      if (typeof rest === 'string') {
        send(socket, { type: 'refused', reason: rest });
        return;
      }
      if (who.role !== 'gm') {
        send(socket, { type: 'refused', reason: 'відпочинок оголошує майстер' });
        return;
      }
      const author: Author = { kind: 'gm', id: who.id };
      const word = rest.kind === 'short' ? 'короткий відпочинок' : 'довгий відпочинок';
      // What came back, one line per character, for every screen (F-113) — including
      // "nothing to give back", so a quiet rest no longer looks like a broken one.
      const lines: Record<string, string> = {};
      for (const [slug, current] of Object.entries(state.all())) {
        const plan = restPlans[slug]?.[rest.kind];
        if (plan === undefined) continue;
        const changes = applyRest(plan, current, sheets[slug]?.limitedFeatures ?? []);
        lines[slug] = restSummary(changes, current);
        // At 0 a short rest gives back no hit points by itself: only hit dice the player
        // spends, healing, or 1d4 hours for a stable one (the book; F-117).
        const max = sheets[slug]?.maxHitPoints;
        const lost = typeof current.hitPointsLost === 'number' ? current.hitPointsLost : 0;
        if (rest.kind === 'short' && max !== undefined && lost >= max) {
          lines[slug] = `${lines[slug]} · на 0 ХП відпочинок сам ХП не повертає: кубики здоровʼя (витрачає гравець) або лікування`;
        }
        // Someone who spent nothing and lost nothing needs no event. A log line that
        // changes nothing is noise in the GM's feed.
        if (Object.keys(changes).length === 0) continue;
        const result = state.apply(slug, changes, author, `${word} · ${lines[slug]}`);
        if (typeof result === 'string') continue;
        publish(result);
      }
      broadcastAll({ type: 'rested', kind: rest.kind, lines });
    },

    // Closing a session: roll the log over first, then commit. The rollover is the part
    // that must not fail — a missing git cannot be allowed to keep the table from
    // starting the next session — so git only gets to report how it went.
    'close-session': ({ socket, who }) => {
      if (who.role !== 'gm') {
        send(socket, { type: 'refused', reason: 'сесію закриває майстер' });
        return;
      }
      if (game.closing) {
        send(socket, { type: 'refused', reason: 'сесія вже закривається' });
        return;
      }
      game.closing = true;
      const closed = log.sessionNumber;
      const events = log.read().events.length;
      // The scene belongs to the evening that is ending (F-085): whoever is still in it
      // goes now, with a line in THIS session's log, so neither the GM's screen nor a
      // player's phone carries last month's merchant into the next game.
      if (npcs.count > 0) {
        npcs.clear({ kind: 'system', id: 'system' });
        broadcastNpcs();
      }
      // The game.weather of the evening goes out with it (F-086): otherwise the next game
      // would start with last month's rain in everybody's numbers and nothing in the
      // new log to say why.
      if (game.weather !== null) {
        // A queued switch goes out with the evening too (F-072), and before the sky
        // itself, so the new log reads in the order things happened.
        const dropped = game.weather.clearQueue({ kind: 'system', id: 'system' }, 'кінець сесії') !== null;
        if (game.weather.on) game.weather.set({ kind: 'system', id: 'system' }, null);
        if (dropped || game.weather.on === false) weatherChanged();
      }
      const opened = log.next();
      // Their lines belong to the evening as well, and so do the undo buttons on them (F-208).
      npcs.newEvening();
      game.weather?.newEvening();
      broadcastNpcs();
      // The one file to take away (F-180). Written BEFORE git is even asked, and
      // whatever git then answers: a failed commit is exactly the moment this file is
      // the only copy of the evening, so it must never be the thing that is skipped.
      const bundle = writeSessionBundle(stateDir, game.bundleDir(), closed);
      if (bundle.made) console.log(`  Сесію ${closed} збережено одним файлом: ${bundle.file}`);
      else console.log(`  Увага: файл сесії не записався — ${bundle.reason}`);
      const saving = demo
        ? Promise.resolve({ saved: false as const, reason: DEMO_NOT_SAVED })
        : commitState(repoDir, stateDir, sessionCommitMessage(closed, events));
      void saving
        .catch((error: unknown) => ({ saved: false as const, reason: String(error) }))
        .then((save) => {
          game.closing = false;
          broadcastAll({ type: 'session-closed', closed, opened, events, save, bundle });
        });
    },

    'glossary-search': ({ data, socket, who }) => {
      if (who.role !== 'gm') {
        send(socket, { type: 'refused', reason: 'глосарій править майстер' });
        return;
      }
      const q = String((data as { q?: unknown }).q ?? '').slice(0, 100);
      send(socket, { type: 'glossary-found', q, rows: searchCatalog(catalog, q, glossary.terms) });
    },

    'glossary-set': ({ data, socket, who }) => {
      const edit = parseGlossarySet(data);
      if (typeof edit === 'string') {
        send(socket, { type: 'refused', reason: edit });
        return;
      }
      if (who.role !== 'gm') {
        send(socket, { type: 'refused', reason: 'глосарій править майстер' });
        return;
      }
      const next = { ...glossary.terms };
      if (edit.value === '') delete next[edit.key];
      else next[edit.key] = edit.value;
      try {
        saveGlossary(stateDir, next);
      } catch (error) {
        send(socket, { type: 'refused', reason: `глосарій не записався: ${(error as Error).message}` });
        return;
      }
      glossary.terms = next;
      game.termIndex = buildTermIndex(compendium, sheets, SKILLS, next, catalog);
      broadcastAll({ type: 'glossary', terms: next });
      for (const c of connected.values()) {
        if (c.role === 'gm') send(c.socket, { type: 'glossary-index', rows: game.termIndex });
      }
    },
  } satisfies Partial<Handlers>;
}
