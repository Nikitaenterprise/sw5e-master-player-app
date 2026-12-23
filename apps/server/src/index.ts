// Application server: serves the page to the local network and keeps everyone
// connected aware of who else is online.
//
// One process, one port, no database. `start()` puts the running game together from the
// files and the event log, answers the pages' plain requests and greets each screen; what
// a screen asks for after that is answered in `messages/`, one handler per message (F-196).
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { connect, type Server as NetServer, type Socket } from 'node:net';
import { readFile, stat } from 'node:fs/promises';
import { copyFileSync, cpSync, createReadStream, existsSync, mkdirSync } from 'node:fs';
import { rmSync } from 'node:fs';
import { dirname, join, normalize, extname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  DEFAULT_PORT,
  parseHello,
  type SceneNote,
  type WeatherNow,
  ATTITUDE_BRIEF_KEY,
  HELP_BRIEF_KEY,
  combatForPlayer,
  type Author,
  type Client,
  type FromServer,
  type PrintData,
  type TermKind,
  type HolotableEffect,
  type GameEvent,
  itemKey,
  chatFor,
  type ShipSummary,
  type RoleCard,
  nextTurnRound,
  handoutsFor,
  type ChatLine,
  type HandoutLine,
  HISTORY_LIMIT,
  type QuestionsMessage,
  type LevelCallEnded,
  type LevelCallMessage,
  type LevelUpChoice,
  type RawEvent,
  type SheetSummary,
  type CatalogKind,
  type CatalogRow,
} from '@holotable/protocol';
import type { ClientKind, Connected, Game, Handlers } from './messages/game.js';
import { changeHandlers } from './messages/change.js';
import { combatHandlers } from './messages/combat.js';
import { encounterHandlers } from './messages/encounter.js';
import { itemsHandlers } from './messages/items.js';
import { levelsHandlers } from './messages/levels.js';
import { sceneHandlers } from './messages/scene.js';
import { sessionHandlers } from './messages/session.js';
import { spaceHandlers } from './messages/space.js';
import { talkHandlers } from './messages/talk.js';
import { respond } from './compress.js';
import { Log } from './log.js';
import { State } from './state.js';
import { CombatTracker } from './combat.js';
import { SceneNpcs } from './npcs.js';
import { SceneWeather, loadWeather } from './weather.js';
import { summarizeFights } from './summary.js';
import { isAllowedHost, isLoopback, isSameOrigin, securityHeaders, inlineScriptHashes, MAX_MESSAGE_BYTES } from './guard.js';
import { loadShips, ShipStates, systemDamageTable } from './ships.js';
import { crewProblems, loadDeployments } from './deployments.js';
import { roleCards, shipActionCards, summarizeActions, summarizeCards } from './roles.js';
import { CrewStations } from './crew.js';
import { loadScenario, withScenarioGrants, withScenarioItems } from './scenario.js';
import { loadHomebrew, itemsOf, homebrewFile, homebrewDefs, homebrewCandidates } from './homebrew.js';
import type { RawCharacter } from '../../../packages/schema/src/rawCharacter.js';
import { companionPlanFor, levelUpChanges, planFor, rawNotes, reconcileRaw } from './rawWrites.js';
import { LevelCall } from './levelCall.js';
import { Questions } from './questions.js';
import { loadModifications, partsOf, type HomebrewPart } from './parts.js';
import { rankPlan, tierPlan } from './shipLevels.js';
import { readCharacter, readCompanion, readDeployment, readFolder, readShip } from './sheetFiles.js';
import { computeSummaries, summaryFrom, computeRestPlans, computeCompanions, companionsForPrint, companionRules, profilesForPrint } from './sheets.js';
import { buildDescriptions } from './descriptions.js';
import {
  monsterProfile,
  healingKit,
  type EnemyProfile,
  type PartyKit,
} from '../../../packages/engine/src/index.js';
import { catalogRows } from './catalog.js';
import { localAddress, qrForTerminal } from './network.js';
import { openInBrowser } from './open-browser.js';
import { PORT_TAKEN, secondStart, whoHolds, type Decision } from './second-start.js';
import { saveDir } from './handoff.js';
import { findPicture, listStory, readStory, storyDir, storySources } from './story.js';
import { loadGlossary, loadSummaries } from './glossary.js';
import { loadTable } from './table.js';
import { buildTermCatalog, buildTermIndex, shipTerms } from './termIndex.js';
import { searchReference, presentDoc, resolveTerm, attitudeSentence, helpSentence, buildBriefs, exhaustionTable } from './reference.js';
import { loadCompendium, CONTENT_TYPES, type ContentType } from '@holotable/compendium';

const TERM_KINDS: readonly string[] = [
  'ability', 'skill', 'condition', 'damage', 'property', 'species', 'class', 'archetype', 'weapon', 'maneuver',
  'power', 'feat', 'background', 'item', 'monster',
  // Ships (F-091).
  'deployment', 'starship-size', 'starship-weapon', 'technique', 'venture', 'ship-action',
];
const isTermKind = (k: string): k is TermKind => TERM_KINDS.includes(k);

const isContentType = (t: string | undefined): t is ContentType =>
  t !== undefined && (CONTENT_TYPES as readonly string[]).includes(t);
import { SKILLS } from '../../../packages/engine/src/skills.js';

const SITE_ROOT = join(import.meta.dirname, '..', '..', 'web', 'dist');

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  // F-145: the headings' face ships as TrueType, so the server must name it one.
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
};

export interface Server {
  port: number;
  connectedCount: () => number;
  state: State;
  /** Live: changes when the GM closes a session. */
  readonly sessionNumber: number;
  close: () => Promise<void>;
}

export interface Options {
  /** Event log directory. Defaults to state/events in the repository root. */
  eventsDir?: string;
  /** Directory of source character exports. */
  charactersDir?: string;
  /** Session number. Defaults to the latest existing log. */
  sessionNumber?: number;
  /** Companion sheets (F-039). Defaults to the companions folder beside the exports. */
  companionsDir?: string;
  /**
   * Repository the "close session" button commits to, and the state folder inside it.
   * Default: this repository and its state/. Tests point both at a scratch repository,
   * so no test can ever commit into the owner's history.
   */
  repoDir?: string;
  stateDir?: string;
  /** Ship sheets (F-060). Default: state/ships/ inside `stateDir`. */
  shipsDir?: string;
  /**
   * The owner's story folder (F-161). Default: beside the repository. Tests point it at
   * a scratch folder, so no test ever reads the owner's own sessions.
   */
  storyDir?: string;
  /**
   * Where the one file of a closed session goes (F-180). Default: beside the repository,
   * so deleting the repository folder does not take it along. Tests point it at a scratch
   * folder, so no test ever writes next to the owner's own repository.
   */
  saveDir?: string;
  /**
   * Demo mode (F-037): the four-screen demo writes into its own throwaway log and never
   * commits, so acceptance clicks do not take up real session numbers.
   */
  demo?: boolean;
}

/**
 * Where the demo keeps its log: inside .cache/, which git ignores. Wiped on every demo
 * start, so the owner always accepts features against the same numbers — the ones in
 * the source exports.
 */
export function demoEventsDir(root: string): string {
  return join(root, '.cache', 'demo', 'events');
}

/** Options for a demo run: a fresh, empty demo log. */
export function demoOptions(root: string): Options {
  const eventsDir = demoEventsDir(root);
  // The whole demo folder goes: the log and the table settings alike start clean.
  rmSync(dirname(eventsDir), { recursive: true, force: true });
  // Since F-135 a choice is written into the character's own file. The demo writes into
  // its own copy of the characters, so accepting a feature never touches the owner's.
  const source = join(root, 'state', 'characters');
  if (!existsSync(source)) return { demo: true, eventsDir };
  const characters = join(dirname(eventsDir), 'characters');
  cpSync(source, characters, { recursive: true });
  // The ship's tier is written into its sheet since F-140: the demo gets its own ship too.
  const shipsSource = join(root, 'state', 'ships');
  const ships = join(dirname(eventsDir), 'ships');
  if (existsSync(shipsSource)) cpSync(shipsSource, ships, { recursive: true });
  return { demo: true, eventsDir, charactersDir: join(characters, 'source-exports'), ...(existsSync(shipsSource) ? { shipsDir: ships } : {}) };
}

const ROOT = join(import.meta.dirname, '..', '..', '..');

export async function start(
  port = DEFAULT_PORT,
  options: Options = {},
): Promise<Server> {
  const connected = new Map<string, Connected>();
  const log = new Log(
    options.eventsDir ?? join(ROOT, 'state', 'events'),
    options.sessionNumber,
  );
  const charactersDir = options.charactersDir ?? join(ROOT, 'state', 'characters', 'source-exports');
  // Companions live next to the source exports (F-039): state/characters/companions.
  const companionsDir = options.companionsDir ?? join(dirname(charactersDir), 'companions');
  // Choices written into the characters' files (F-135). Before anything reads a file: a
  // write the log holds but a power cut kept out of the file goes in now.
  const rawLines = log.readAll().raws;
  // Ships and deployment sheets too (F-140); each folder replays only its own lines.
  const shipsDir = options.shipsDir ?? join(options.stateDir ?? join(ROOT, 'state'), 'ships');
  const deploymentsDir = join(dirname(charactersDir), 'deployments');
  for (const said of [
    ...reconcileRaw(charactersDir, rawLines, 'character'),
    ...reconcileRaw(companionsDir, rawLines, 'companion'),
    ...reconcileRaw(shipsDir, rawLines, 'ship'),
    ...reconcileRaw(deploymentsDir, rawLines, 'deployment'),
  ]) console.log(`  ${said}`);
  // A level called at the table (F-137), picked up from the log after a restart.
  const levelCall = new LevelCall(log, log.readAll().levels);
  // What broke in the last hot update (F-141), for the GM's red line; null — nothing.
  let hotProblem: string | null = null;
  // Questions sent to one phone about a past level's choice (F-138).
  const questions = new Questions(log, log.readAll().questions);
  const state = new State(log, charactersDir, companionsDir);
  // Handouts (F-071): from every session played, so last session's letter is still there.
  const handouts: HandoutLine[] = log.readAll().handouts;
  const sendHandouts = (c: { socket: WebSocket; role: string; character?: string }): void =>
    send(c.socket, { type: 'handouts', handouts: handoutsFor(handouts, c.role === 'gm' ? 'gm' : 'player', c.character) });
  // Messages at the table (F-187): every session's, like the handouts — a chat from last
  // month is still there when somebody looks. The server holds them all and gives each
  // screen only the conversations it is in: a message somebody is not in must not be in
  // their JSON at all, the rule the enemies' numbers follow (F-055).
  const chat: ChatLine[] = log.readAll().chat;
  const sendChat = (c: { socket: WebSocket; role: string; character?: string }): void =>
    send(c.socket, { type: 'chat', messages: chatFor(chat, c.role === 'gm' ? 'gm' : 'player', c.character) });
  // The scene's NPCs (F-085): rebuilt from the log, like the fight.
  const npcs = new SceneNpcs(log, () => glossary.terms);
  /** The weather as one screen gets it: the file's problems are the GM's alone (F-086). */
  const weatherFor = (role: string): WeatherNow | null => {
    const view = weather?.view() ?? null;
    if (view === null) return null;
    return role === 'gm' ? view : { ...view, problems: [] };
  };
  const sendNpcs = (c: { socket: WebSocket; role: string }): void =>
    send(c.socket, { type: 'npcs', npcs: npcs.view(c.role === 'gm' ? 'gm' : 'player') });
  /**
   * The scene's trace for the GM's feed: the NPC lines (F-085) and the weather's (F-086)
   * in one list, in the order they happened. The GM's business alone, as the feed is.
   */
  const sceneNotes = (): SceneNote[] =>
    [...npcs.notes(), ...(weather?.notes() ?? [])].sort((a, b) => a.at - b.at);
  /** The sky moved: every sheet is computed again, and every screen hears about it. */
  const weatherChanged = (): void => {
    for (const slug of Object.keys(sheets)) sheets[slug] = sheetOf(slug);
    for (const c of connected.values()) send(c.socket, { type: 'weather', weather: weatherFor(c.role) });
    broadcastSheets();
    broadcastSceneNotes();
  };
  /**
   * A character's own file changed (F-135): its card, its rests and the feed are worked
   * out again, and every screen hears about it — no restart.
   */
  /** The character's own sheet as sw5e.com wrote it — read fresh, never cached for writes. */
  const rawOf = (slug: string): RawCharacter | null => {
    const read = readCharacter(charactersDir, slug);
    return read.ok ? read.value : null;
  };
  /** What a player's draft chose, as the GM reads it — or why it cannot be written. */
  const describeDraft = (slug: string, choice: LevelUpChoice): string => {
    const raw = rawOf(slug);
    if (raw === null) return 'файл персонажа не читається';
    const built = levelUpChanges(raw, compendium, choice);
    return 'refused' in built ? `не запишеться: ${built.refused}` : built.text;
  };
  /** The called level as one screen may see it: the GM — everyone; a phone — itself only. */
  const levelCallFor = (c: { role: string; character?: string }): LevelCallMessage => {
    if (!levelCall.open) return { type: 'level-call', call: null };
    const entries = levelCall.entries(rawLines, describeDraft);
    const mine = c.role === 'gm' ? entries : entries.filter((e) => e.character === c.character);
    return { type: 'level-call', call: mine.length === 0 ? null : { at: levelCall.at, entries: mine } };
  };
  /** With `ended` the call has just closed, and each screen hears how — about its own (F-213). */
  const broadcastLevelCall = (ended?: LevelCallEnded): void => {
    for (const c of connected.values()) {
      const mine = ended?.entries.filter((e) => c.role === 'gm' || e.character === c.character) ?? [];
      send(c.socket, { ...levelCallFor(c), ...(ended === undefined || mine.length === 0 ? {} : { ended: { reason: ended.reason, entries: mine } }) });
    }
  };
  /** The open questions one screen may see: the GM — all; a phone — its own (F-138). */
  const questionsFor = (c: { role: string; character?: string }): QuestionsMessage => {
    const open = questions.list((character, text) => (sheets[character]?.choices ?? []).some((g) => g.text === text));
    return { type: 'questions', questions: c.role === 'gm' ? open : open.filter((q) => q.character === c.character) };
  };
  const broadcastQuestions = (): void => {
    for (const c of connected.values()) send(c.socket, questionsFor(c));
  };
  const characterFileChanged = (slug: string): void => {
    sheets[slug] = sheetOf(slug);
    const plans = computeRestPlans(ROOT, charactersDir)[slug];
    if (plans !== undefined) restPlans[slug] = plans;
    broadcastSheets();
    // The raw sheet the homebrew items are matched against is the file's, so it is read again.
    const raw = rawOf(slug);
    if (raw !== null) raws[slug] = raw;
    matchHomebrew();
    for (const c of connected.values()) if (c.role === 'gm') send(c.socket, { type: 'raw-notes', notes: rawNotes(rawLines, rawName) });
    broadcastLevelCall();
    broadcastQuestions();
    refreshCompanions();
  };
  /**
   * A companion's numbers follow its owner's level and its own file (F-139): worked out
   * again, in the same object every screen holds, and sent to everyone.
   */
  /** Whose file a written line is about, as the feed names it: a droid or a ship by name. */
  const rawName = (slug: string): string | undefined => companions[slug]?.name ?? loadedShips.summaries[slug]?.name;
  const sendRawNotes = (): void => {
    for (const c of connected.values()) if (c.role === 'gm') send(c.socket, { type: 'raw-notes', notes: rawNotes(rawLines, rawName) });
  };
  /** A ship's sheet changed (F-140): read again into the same objects, and sent out. */
  const reloadShips = (): void => {
    const fresh = loadShips(shipsDir, compendium);
    for (const slug of Object.keys(loadedShips.summaries)) if (fresh.summaries[slug] === undefined) delete loadedShips.summaries[slug];
    Object.assign(loadedShips.summaries, fresh.summaries);
    loadedShips.problems.splice(0, loadedShips.problems.length, ...fresh.problems);
    broadcastAll(shipsMessage());
    broadcastRoleCards();
  };
  /** A deployment sheet changed (F-140): the ranks on the cards and on paper follow. */
  const reloadDeployments = (): void => {
    const fresh = loadDeployments(deploymentsDir, Object.keys(sheets));
    for (const slug of Object.keys(loadedDeployments.byCharacter)) if (fresh.byCharacter[slug] === undefined) delete loadedDeployments.byCharacter[slug];
    Object.assign(loadedDeployments.byCharacter, fresh.byCharacter);
    loadedDeployments.problems.splice(0, loadedDeployments.problems.length, ...fresh.problems);
    broadcastRoleCards();
  };
  /** After any write (F-135…F-140): what depends on that file is worked out again. */
  const fileWritten = (line: RawEvent): void => {
    const kind = line.file ?? 'character';
    if (kind === 'character') characterFileChanged(line.character);
    else {
      if (kind === 'companion') refreshCompanions();
      if (kind === 'ship') reloadShips();
      if (kind === 'deployment') reloadDeployments();
      sendRawNotes();
    }
  };
  const refreshCompanions = (): void => {
    const fresh = computeCompanions(sheets, companionsDir);
    const { problems } = readFolder(companionsDir, readCompanion);
    for (const slug of Object.keys(companions)) {
      noteSheetProblem(slug, problems.get(slug) ?? null);
      // A spoiled file keeps its last good numbers, as a character's does (F-194).
      if (fresh[slug] === undefined && !problems.has(slug)) delete companions[slug];
    }
    Object.assign(companions, fresh);
    broadcastAll({ type: 'companions', companions, rules: companionRuleText });
    followFight(); // a companion acts with its owner, on its own initiative (F-039)
  };
  const broadcastSceneNotes = (): void => {
    for (const c of connected.values()) if (c.role === 'gm') send(c.socket, { type: 'scene-notes', notes: sceneNotes() });
  };
  const broadcastNpcs = (): void => {
    for (const c of connected.values()) sendNpcs(c);
    broadcastSceneNotes();
  };
  // Computed once at startup, never written anywhere (ADR 0003). An engine change shows
  // up on the next restart without touching a file in state/.
  // Effects on a character (F-065) are part of its card: computed with them, and again
  // whenever they change. The object stays the same, so everyone holding it sees the update.
  const effectsOf = (slug: string): HolotableEffect[] => {
    const list = state.one(slug)?.holotableEffects;
    return Array.isArray(list) ? (list as HolotableEffect[]) : [];
  };
  /**
   * What a sheet is computed with: the character's own effects and the scene's (F-086).
   * Kept apart from `effectsOf` on purpose — that one is the character's state, and the
   * weather must never be written into it.
   */
  // `weather` is built further down, once the state folder is known: until then a sheet
  // is computed without the scene, and the sheets are computed again the moment it is.
  let weather: SceneWeather | null = null;
  // Parts in weapons (F-088): their effects count like the weather's, worked out once the
  // homebrew items are known, and again whenever they change.
  let parts: Record<string, ReturnType<typeof partsOf>> = {};
  const sheetEffectsOf = (slug: string): HolotableEffect[] => [...effectsOf(slug), ...(weather?.effects() ?? []), ...(parts[slug]?.effects ?? [])];
  // Which slot an item takes (F-148). Like the weather above, it is only known once the
  // homebrew file is read, so until then nothing declares a slot and armour alone fills
  // the body; the sheets are computed again the moment the file is in.
  let slotCatalogue: Map<string, string> = new Map();
  const slotOf = (itemName: string): string | undefined => slotCatalogue.get(itemKey(itemName));
  // What the table is wearing right now (F-176): the sheet's own "equipped" plus every
  // putting on and taking off since, which live in the log like everything else.
  const wornOf = (slug: string): Record<string, number> => {
    const value = state.one(slug)?.holotableWorn;
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, number>)
      : {};
  };
  const sheets = computeSummaries(ROOT, charactersDir, sheetEffectsOf, slotOf, wornOf);
  // Files that could not be read (F-194): their characters are out of the party, the rest
  // play on. Said in the console window and on the GM's screen, by the file's name.
  const sheetProblems = new Map([
    ...readFolder(charactersDir, readCharacter).problems,
    ...readFolder(companionsDir, readCompanion).problems,
  ]);
  for (const problem of sheetProblems.values()) console.log(`  Увага: ${problem}`);
  const sheetProblemsMessage = (): FromServer => ({ type: 'sheet-problems', problems: [...sheetProblems.values()] });
  function noteSheetProblem(slug: string, problem: string | null): void {
    if ((sheetProblems.get(slug) ?? null) === problem) return;
    if (problem === null) sheetProblems.delete(slug);
    else sheetProblems.set(slug, problem);
    for (const c of connected.values()) if (c.role === 'gm') send(c.socket, sheetProblemsMessage());
  }
  /** One character's card: the engine's numbers, and the parts in its weapons (F-088). */
  function sheetOf(slug: string): SheetSummary {
    const file = readCharacter(charactersDir, slug);
    noteSheetProblem(slug, file.ok ? null : file.problem);
    // Spoiled in the middle of the evening (F-194): the last good card stays — only the
    // party's own slugs come here, so there is one — and the GM is told why it stands still.
    if (!file.ok) return sheets[slug] as SheetSummary;
    const summary = summaryFrom(ROOT, file.value, slug, sheetEffectsOf(slug), slotOf, wornOf(slug));
    const own = parts[slug]?.parts ?? [];
    return own.length === 0 ? summary : { ...summary, weaponParts: own };
  }
  const restPlans = computeRestPlans(ROOT, charactersDir);
  const repoDir = options.repoDir ?? ROOT;
  const stateDir = options.stateDir ?? join(ROOT, 'state');
  const demo = options.demo === true;
  const glossary = loadGlossary(stateDir);
  // Short Ukrainian lines for the printed sheet (F-143); a missing file costs nothing.
  const summaries = loadSummaries(stateDir);
  // The bestiary read through the generator's eyes (F-079). Kept per party armour
  // class, because that is the only part of the party the numbers depend on.
  const enemyProfileCache = new Map<number, EnemyProfile[]>();
  // What the party's powers can do besides damage (F-081), read from the archive once.
  let healingCache: PartyKit | null = null;
  const kit = (): PartyKit => {
    healingCache ??= healingKit(compendium.all('power') as { name: string; description?: unknown }[]);
    return healingCache;
  };
  const enemyProfiles = (partyArmorClass: number): EnemyProfile[] => {
    const cached = enemyProfileCache.get(partyArmorClass);
    if (cached !== undefined) return cached;
    const built = compendium.all('monster')
      .map((doc) => monsterProfile(doc, partyArmorClass))
      .filter((profile): profile is EnemyProfile => profile !== null);
    enemyProfileCache.set(partyArmorClass, built);
    return built;
  };
  if (glossary.problem !== null) console.log(`  Увага: ${glossary.problem}`);
  // The editor's list of terms: computed once, like the sheets (F-033).
  const compendium = loadCompendium({ root: ROOT });
  // Ships (F-060): numbers from the engine, state from the log — visible to every screen.
  const loadedShips = loadShips(shipsDir, compendium);
  for (const problem of loadedShips.problems) console.log(`  Увага: ${problem}`);
  const ships = new ShipStates(log, loadedShips.baseline);
  // What each level of system damage does — the ship's exhaustion table (F-063).
  const systemDamageLevels = systemDamageTable(compendium);
  // Crew deployment sheets (F-076, read here for F-031): who is at which station, with
  // what they took there. The owner's files; a broken one is named, not fatal.
  const loadedDeployments = loadDeployments(deploymentsDir, Object.keys(sheets));
  for (const problem of loadedDeployments.problems) console.log(`  Увага: ${problem}`);
  // Who sits at which station (F-061): the sheet says where they started, the log says
  // where the GM has moved them since. Every screen reads the stations from here, so a
  // seating change shows up on the ship's strip, the sheet and the cards at once.
  const crew = new CrewStations(
    log,
    new Map(Object.entries(loadedShips.summaries).map(([slug, summary]) => [slug, summary.crew])),
  );
  const shipSummary = (slug: string): ShipSummary | undefined => {
    const summary = loadedShips.summaries[slug];
    return summary === undefined ? undefined : { ...summary, crew: crew.of(slug) };
  };
  const shipSummaries = (): Record<string, ShipSummary> =>
    Object.fromEntries(Object.keys(loadedShips.summaries).map((slug) => [slug, shipSummary(slug) as ShipSummary]));
  const shipsMessage = (): FromServer => ({
    type: 'ships',
    ships: Object.fromEntries(Object.entries(shipSummaries()).map(([slug, summary]) => [slug, { summary, state: ships.one(slug) ?? {} }])),
    systemDamageLevels,
  });
  const partyNames = (): Record<string, string> =>
    Object.fromEntries(Object.entries(sheets).map(([slug, sheet]) => [slug, sheet.name]));
  const allRoleCards = (): RoleCard[] => roleCards(
    compendium,
    Object.values(shipSummaries()).flatMap((summary) => summary.crew),
    loadedDeployments.byCharacter,
    partyNames(),
  );
  /** The card of the station this player mans, or none when the GM has not seated them. */
  const roleCardFor = (character: string | undefined): FromServer => {
    const actions = shipActionCards(compendium);
    if (character === undefined) return { type: 'role-card', ship: null, card: null, actions };
    const slug = Object.keys(loadedShips.summaries).find((s) => crew.stationOf(s, character) !== undefined);
    if (slug === undefined) return { type: 'role-card', ship: null, card: null, actions };
    const card = roleCards(compendium, crew.of(slug), loadedDeployments.byCharacter, partyNames())
      .find((c) => c.character === character) ?? null;
    return { type: 'role-card', ship: slug, card, actions };
  };
  const broadcastRoleCards = (): void => {
    for (const c of connected.values()) {
      if (c.role !== 'gm') send(c.socket, roleCardFor(c.character));
    }
  };
  // Every name the glossary can hold (F-052), and the editor's list built from it.
  // The ship's own words go in too (F-091): the size, the weapons, who sits where, what they took.
  const shipTermsNow = (): { kind: TermKind; name: string }[] => shipTerms(Object.values(loadedShips.summaries), loadedDeployments.byCharacter);
  const catalog = buildTermCatalog(compendium, sheets, SKILLS, shipTermsNow());
  // Rebuilt after every glossary edit: a word just added for a creature must be findable.
  let termIndex = buildTermIndex(compendium, sheets, SKILLS, glossary.terms, catalog);
  // A few lines from the book per term, for hover hints (F-051). Computed once.
  const briefs = buildBriefs(compendium, termIndex, glossary.terms);
  // The book's own sentence about an NPC's attitude rides along with the term briefs (F-085).
  const attitudeLine = attitudeSentence(compendium);
  if (attitudeLine !== null) briefs[ATTITUDE_BRIEF_KEY] = attitudeLine;
  // And the book's answer to "can I help with this check?" (F-173), for the skills panel.
  const helpLine = helpSentence(compendium);
  if (helpLine !== null) briefs[HELP_BRIEF_KEY] = helpLine;
  // The book's conditions, for the pickers on both screens (F-175). Read from the same
  // term index the GM's own picker is built from, so the two lists cannot drift apart.
  const conditionNames = (): string[] => termIndex
    .filter((row) => row.kind === 'condition' && row.english !== 'Exhaustion')
    .map((row) => row.english)
    .sort((a, b) => a.localeCompare(b));
  // What each level of exhaustion does, from the book's table (F-056).
  const exhaustion = exhaustionTable(compendium);
  // Who counts the modifiers, per character (F-064, ADR 0007). A plain file in state/,
  // like the glossary, so the owner can fix it by hand.
  // Who counts is the table's real choice — so the demo keeps its own, next to its log
  // in .cache/demo, and acceptance clicks never flip the owner's setting in state/.
  const tableDir = demo && options.eventsDir !== undefined ? dirname(options.eventsDir) : stateDir;
  const table = loadTable(tableDir);
  if (table.problem !== null) console.log(`  Увага: ${table.problem}`);
  // The fight (F-054): replayed from the log, so a restart mid-combat changes nothing.
  // Homebrew items with effects (F-066): the owner's file, matched with each sheet. The
  // editor (F-068) writes it; the demo edits its own copy in .cache/demo, like the table
  // settings, so acceptance clicks never change the owner's items.
  const homebrewDir = demo ? tableDir : stateDir;
  // Weather as an effect of the scene (F-086): the owner's file says what the weathers
  // are, the log says which one is on. In demo the same file is read — the demo switches
  // weather in its own throwaway log, and the file itself is never written to.
  const weatherData = loadWeather(stateDir);
  weather = new SceneWeather(log, weatherData.file, weatherData.problems);
  for (const problem of weatherData.problems) console.log(`  ${problem}`);
  // A weather left on when the laptop died is on again now, so the sheets must say so.
  if (weather.effects().length > 0) {
    for (const slug of Object.keys(sheets)) sheets[slug] = sheetOf(slug);
  }
  if (demo && !existsSync(homebrewFile(tableDir)) && existsSync(homebrewFile(stateDir))) {
    mkdirSync(dirname(homebrewFile(tableDir)), { recursive: true });
    copyFileSync(homebrewFile(stateDir), homebrewFile(tableDir));
  }
  const raws: Record<string, RawCharacter> = {};
  for (const slug of Object.keys(sheets)) {
    const raw = rawOf(slug);
    if (raw !== null) raws[slug] = raw;
  }
  // The test-session scenario (F-087): its items and who carries them — in the demo only.
  const scenarioData = demo ? loadScenario(stateDir, Object.keys(raws)) : { scenario: null, problems: [] };
  for (const problem of scenarioData.problems) console.log(`  Увага: ${problem}`);
  const readHomebrew = () => withScenarioItems(loadHomebrew(homebrewDir), scenarioData.scenario);
  let homebrew = readHomebrew();
  const modificationsDir = join(dirname(charactersDir), 'modifications');
  /** The parts in everyone's weapons, read again: the files, the homebrew items, the book. */
  const refreshParts = (): void => {
    const defs = homebrewDefs(homebrew) as Record<string, HomebrewPart>;
    const next: typeof parts = {};
    for (const slug of Object.keys(sheets)) {
      const loaded = loadModifications(modificationsDir, slug);
      if (loaded.problem !== null) console.log(`  Увага: ${loaded.problem}`);
      next[slug] = partsOf(loaded.raw, compendium, defs);
    }
    parts = next;
    slotCatalogue = new Map(
      [...homebrew.items.values()]
        .filter((item) => item.slot !== undefined)
        .map((item) => [itemKey(item.name), item.slot as string]),
    );
    for (const slug of Object.keys(sheets)) sheets[slug] = sheetOf(slug);
  };
  refreshParts();
  for (const problem of homebrew.problems) console.log(`  Увага: ${problem}`);
  // Looked up by names screens send: no prototype, so "__proto__" finds nothing (F-070).
  const homebrewItems: Record<string, ReturnType<typeof itemsOf>> = Object.create(null) as Record<string, ReturnType<typeof itemsOf>>;
  const matchHomebrew = (): void => {
    for (const slug of Object.keys(raws)) {
      // Items the GM handed this character (F-104) count as carried, so a grenade given
      // out mid-fight can be thrown the same evening (F-149).
      const added = (state.one(slug)?.holotableItemsAdded ?? {}) as Record<string, number>;
      const given = Object.entries(added).filter(([, count]) => count > 0).map(([name]) => name);
      homebrewItems[slug] = itemsOf(
        withScenarioGrants(raws[slug] as RawCharacter, slug, scenarioData.scenario),
        homebrew,
        given,
      );
    }
  };
  matchHomebrew();
  const homebrewFileMessage = (): FromServer => ({
    type: 'homebrew-file',
    items: homebrewDefs(homebrew),
    candidates: homebrewCandidates(Object.values(raws), homebrew),
  });
  const companions = computeCompanions(sheets, companionsDir);
  const companionRuleText = companionRules(ROOT);
  const ownerOf = (slug: string): string | undefined => companions[slug]?.owner;
  const combat = new CombatTracker(log, sheets, () => table.counts, compendium, companions);
  // In a space fight a crew member fires the guns of the ship they sit in (F-125).
  combat.shipWeapons = (character) => Object.values(shipSummaries())
    .filter((s) => s.crew.some((c) => c.character === character))
    .flatMap((s) => s.weapons.map((w) => ({ name: w.name, toHit: s.weaponAbilityModifier })));
  /** Where "until the next turn" of this character ends, when there is a fight (F-074). */
  const nextTurnOf = (slug: string): { round: number; of: string } | undefined => {
    const view = combat.view();
    const round = view === null ? null : nextTurnRound(view, slug);
    return round === null ? undefined : { round, of: slug };
  };
  // The fight as each screen may see it: the GM everything, a player no enemy numbers (F-055).
  const combatFor = (role: string): FromServer => ({
    type: 'combat',
    combat: role === 'gm' ? combat.view() : combatForPlayer(combat.view()),
  });
  /** The fight as the screens were last told it. */
  let toldFight = '';
  const broadcastCombat = (): void => {
    toldFight = JSON.stringify(combat.view());
    for (const c of connected.values()) send(c.socket, combatFor(c.role));
  };
  /**
   * The fight, when it is no longer what the screens show: its order is worked out from the
   * sheets, so "+2 Dexterity" moves a person in it (F-209).
   */
  const followFight = (): void => {
    if (JSON.stringify(combat.view()) !== toldFight) broadcastCombat();
  };
  const broadcastSheets = (): void => {
    broadcastAll({ type: 'sheets', sheets });
    followFight();
  };

  const list = (): Client[] =>
    [...connected.values()]
      .map(({ socket: _socket, ...rest }) => rest)
      .sort((a, b) => a.since - b.since);

  const send = (socket: WebSocket, m: FromServer): void => {
    if (socket.readyState === 1) socket.send(JSON.stringify(m));
  };

  const broadcastAll = (m: FromServer): void => {
    for (const { socket } of connected.values()) send(socket, m);
  };

  const broadcastClients = (): void => broadcastAll({ type: 'clients', clients: list() });

  /**
   * An event of character state, to everyone — and, when it changed someone's effects,
   * their recomputed card too (F-065).
   */
  const publish = (event: GameEvent): void => {
    broadcastAll({ type: 'event', event, state: state.one(event.character) ?? {} });
    if (event.changes.some((c) => c.field === 'holotableEffects' || c.field === 'holotableWorn') && sheets[event.character] !== undefined) {
      sheets[event.character] = sheetOf(event.character);
      broadcastSheets();
    }
    // A thing the GM handed over may be one the homebrew file knows (F-104, F-149):
    // the screens must see it as carried before anyone reaches for it.
    if (event.changes.some((c) => c.field === 'holotableItemsAdded')) {
      matchHomebrew();
      broadcastAll({ type: 'homebrew', items: homebrewItems, problems: homebrew.problems });
    }
  };

  const http = createServer((req, response) => {
    // A request that names this server by a domain name comes from someone else's page
    // pointed at this computer (DNS rebinding): turned away before anything is read (F-070).
    if (!isAllowedHost(req.headers.host)) {
      response.writeHead(421, { 'content-type': 'text/plain; charset=utf-8' }).end('невідома адреса сервера');
      return;
    }
    for (const [header, value] of Object.entries(securityHeaders(req.headers.host))) response.setHeader(header, value);
    // A request that trips over a bug answers 500 — it never takes the session down (F-070).
    try {
      route(req, response);
    } catch (error) {
      console.error('  Помилка запиту:', (error as Error).message);
      if (!response.headersSent) response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      response.end('внутрішня помилка');
    }
  });

  const catalogs: Partial<Record<CatalogKind, CatalogRow[]>> = {};
  const route = (req: IncomingMessage, response: ServerResponse): void => {
    /** The sheets and the book as JSON, compressed on the way (F-197); never kept by the browser. */
    const answer = (code: number, body: unknown): void =>
      respond(req, response, code, { 'content-type': TYPES['.json'] as string, 'cache-control': 'no-store' }, JSON.stringify(body));
    // The print page reads everything at once over plain HTTP: it is not a screen at
    // the table, so it must not show up in the list of who is connected.
    if ((req.url ?? '').split('?')[0] === '/sheets.json') {
      const data: PrintData = {
        session: log.sessionNumber,
        sheets,
        characters: state.all(),
        glossary: glossary.terms,
        // The ship sheet (F-031) reads the same way the paper sheets do: one request,
        // the engine's numbers, no socket and no place at the table.
        ships: Object.fromEntries(Object.entries(shipSummaries())
          .map(([slug, summary]) => [slug, { summary, state: ships.one(slug) ?? {} }])),
        deployments: loadedDeployments.byCharacter,
        shipProblems: [
          ...loadedShips.problems,
          ...loadedDeployments.problems,
          ...Object.values(shipSummaries()).flatMap((summary) =>
            crewProblems(summary.crew, loadedDeployments.byCharacter, partyNames())),
        ],
        // The station cards (F-032): the book's text for every station, with what the
        // player at it actually chose. Built on the spot from the archive.
        // With the owner's short Ukrainian lines for paper (F-146).
        roles: summarizeCards(allRoleCards(), summaries.summaries),
        shipActions: summarizeActions(shipActionCards(compendium), summaries.summaries),
        // The book's words behind every name on the sheet (F-129), built on the spot.
        descriptions: buildDescriptions(sheets, compendium, summaries.summaries),
        // The droid gets a sheet of its own on paper (F-130).
        companions: companionsForPrint(sheets, companionsDir, companionRuleText),
        companionStates: state.companions(),
        // Who the character is, for the biography pages (F-144).
        profiles: profilesForPrint(charactersDir),
      };
      answer(200, data);
      return;
    }
    // The reference (F-049): plain HTTP too, for phones as much as for the GM.
    const url = new URL(req.url ?? '/', 'http://local');
    // The test-session scenario for the demo page (F-087). Outside the demo there is none.
    // What a level-up asks for (F-136): the engine's plan for one character's class. Book
    // data and the character's own choices, read-only; the write goes over the socket.
    // Hot update (F-141): only the supervisor of ЗАПУСТИТИ-З-ОНОВЛЕННЯМ.bat talks here —
    // from this very computer, with the key it handed this process at start. Anyone else,
    // and any run without that mode, gets nothing.
    if (url.pathname === '/api/hot') {
      const token = process.env['HOLOTABLE_HOT_TOKEN'] ?? '';
      const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '');
      if (token === '' || !local || req.method !== 'POST' || req.headers['x-holotable-hot'] !== token) {
        response.writeHead(404).end();
        return;
      }
      let body = '';
      req.on('data', (chunk: Buffer) => { if (body.length < 4000) body += String(chunk); });
      req.on('end', () => {
        let said: { reload?: unknown; problem?: unknown } = {};
        try { said = JSON.parse(body) as typeof said; } catch { /* nothing to say */ }
        hotProblem = typeof said.problem === 'string' ? said.problem.slice(0, 400) : null;
        const reload = said.reload === true;
        for (const c of connected.values()) send(c.socket, { type: 'hot', reload, problem: c.role === 'gm' ? hotProblem : null });
        response.writeHead(204).end();
      });
      return;
    }
    // The ship's next tier and a crew member's next rank (F-140): plans, read-only.
    if (url.pathname === '/api/ship-tier' || url.pathname === '/api/deployment-rank') {
      const who = url.searchParams.get('who') ?? '';
      const ship = url.pathname === '/api/ship-tier';
      if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(who) || (ship ? loadedShips.summaries[who] === undefined : sheets[who] === undefined)) {
        answer(404, { error: ship ? 'такого корабля немає' : 'такого персонажа немає' });
        return;
      }
      if (ship) {
        const raw = readShip(shipsDir, who);
        if (!raw.ok) {
          answer(404, { error: raw.problem });
          return;
        }
        const plan = tierPlan(raw.value, compendium);
        answer(plan === null ? 404 : 200, plan === null ? { error: 'вищого тіра в книзі немає' } : { plan, name: raw.value.name });
      } else {
        const raw = readDeployment(deploymentsDir, who);
        if (!raw.ok) {
          answer(404, { error: raw.problem });
          return;
        }
        const sheet = raw.value;
        const plans = sheet.deployments.flatMap((d) => rankPlan(sheet, d.name, compendium) ?? []);
        answer(200, { plans, name: sheets[who]?.name ?? who });
      }
      return;
    }
    // A companion's next level (F-139): the plan for the GM's screen, read-only.
    if (url.pathname === '/api/companion-level') {
      const who = url.searchParams.get('who') ?? '';
      const summary = companions[who];
      const owner = summary === undefined ? undefined : sheets[summary.owner];
      if (summary === undefined || owner === undefined) {
        answer(404, { error: 'такого компаньйона немає' });
        return;
      }
      const read = readCompanion(companionsDir, who);
      if (!read.ok) {
        answer(500, { error: read.problem });
        return;
      }
      const raw = read.value;
      const plan = companionPlanFor(raw, owner.details.level, owner.name, compendium);
      answer(plan === null ? 404 : 200, plan === null
        ? { error: `рівень ${raw.name} уже дорівнює рівню господаря — заповнювати нічого` }
        : { plan, name: raw.name, ownerName: owner.name });
      return;
    }
    if (url.pathname === '/api/level') {
      const who = url.searchParams.get('who') ?? '';
      const index = Number(url.searchParams.get('class') ?? '0');
      if (sheets[who] === undefined || !Number.isInteger(index) || index < 0) {
        answer(404, { error: 'такого персонажа немає' });
        return;
      }
      const read = readCharacter(charactersDir, who);
      if (!read.ok) {
        answer(500, { error: read.problem });
        return;
      }
      const raw = read.value;
      const plan = planFor(raw, compendium, index);
      answer(plan === null ? 404 : 200, plan === null ? { error: 'далі рівнів у цьому класі немає' } : { plan, unspent: raw.currentStats.unspentLevels ?? 0 });
      return;
    }
    // A picture handed out (F-163). Unlike the story folder above this is NOT loopback
    // only — the phones are the whole point. What guards it is the id: a handout's id is
    // a UUID, and the server tells it only to the screens the handout was sent to
    // (handoutsFor, F-071), so a phone can fetch a picture it was given and no other.
    if (url.pathname === '/api/handout/picture') {
      const id = url.searchParams.get('id') ?? '';
      const line = handouts.find((h) => h.type === 'handout.sent' && h.id === id);
      const taken = handouts.some((h) => h.type === 'handout.withdrawn' && h.handout === id && (h.from ?? []).length === 0);
      const named = line !== undefined && line.type === 'handout.sent' ? line.picture : undefined;
      if (named === undefined || taken) {
        response.writeHead(404).end();
        return;
      }
      const picture = findPicture(options.storyDir ?? storyDir(repoDir), named);
      if ('error' in picture) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, { 'content-type': picture.type, 'content-length': picture.size, 'cache-control': 'no-store' });
      createReadStream(picture.path).pipe(response);
      return;
    }

    // The owner's story folder (F-161): read-only, and only from this very computer.
    // The GM screen is loopback-only (guard.ts) and the phones are not, so the players
    // cannot reach the story even by typing the address. Nothing read here is written
    // down anywhere: the event log goes into git, and the story must stay out of it.
    if (url.pathname === '/api/story' || url.pathname === '/api/story/file'
      || url.pathname === '/api/story/picture' || url.pathname === '/api/story/own') {
      if (!isLoopback(req.socket.remoteAddress)) {
        response.writeHead(404).end();
        return;
      }
      const dir = options.storyDir ?? storyDir(repoDir);
      if (url.pathname === '/api/story') {
        answer(200, listStory(dir));
        return;
      }
      // His own creatures, ships and things out of the story blocks (F-188). It lives
      // behind the same loopback guard as the rest of the story, and NOT in /api/search,
      // which the phones can reach: a statblock he has not brought out yet is a secret.
      if (url.pathname === '/api/story/own') {
        const { sources, problems } = storySources(dir);
        answer(200, { sources, problems });
        return;
      }
      const asked = url.searchParams.get('name') ?? '';
      if (url.pathname === '/api/story/picture') {
        const picture = findPicture(dir, asked);
        if ('error' in picture) {
          answer(404, picture);
          return;
        }
        response.writeHead(200, { 'content-type': picture.type, 'content-length': picture.size, 'cache-control': 'no-store' });
        createReadStream(picture.path).pipe(response);
        return;
      }
      const got = readStory(dir, asked);
      answer('error' in got ? 404 : 200, got);
      return;
    }
    if (url.pathname === '/api/scenario') {
      const scenario = scenarioData.scenario;
      answer(scenario === null ? 404 : 200, scenario === null
        ? { error: 'сценарій тестової сесії є лише в демо' }
        : { name: scenario.name, scenes: scenario.scenes, problems: scenarioData.problems });
      return;
    }
    if (url.pathname === '/api/search') {
      const only = url.searchParams.get('type') ?? undefined;
      const hits = searchReference(
        compendium, url.searchParams.get('q') ?? '', glossary.terms, termIndex,
        isContentType(only) ? only : undefined,
      );
      answer(200, hits);
      return;
    }
    // The reference as lists for the GM's tabs (F-122): built once per kind, then served.
    if (url.pathname === '/api/catalog') {
      const of = url.searchParams.get('of');
      if (of !== 'monsters' && of !== 'items' && of !== 'powers') {
        answer(404, { error: 'такого списку немає' });
        return;
      }
      catalogs[of] ??= catalogRows(compendium, of);
      answer(200, catalogs[of]);
      return;
    }
    if (url.pathname === '/api/term') {
      const kind = url.searchParams.get('kind') ?? '';
      const hit = isTermKind(kind) ? resolveTerm(compendium, kind, url.searchParams.get('name') ?? '', glossary.terms) : null;
      answer(hit === null ? 404 : 200, hit ?? { error: 'такого в довіднику немає' });
      return;
    }
    const docPath = /^\/api\/doc\/([a-z-]+)\/([^/]+)$/.exec(url.pathname);
    if (docPath !== null) {
      // A broken %-code is a bad address, not a reason to fall over (F-070).
      let key: string | null;
      try {
        key = decodeURIComponent(docPath[2] ?? '');
      } catch {
        key = null;
      }
      const doc = key !== null && isContentType(docPath[1]) ? compendium.get(docPath[1], key) : undefined;
      if (doc === undefined) {
        answer(404, { error: 'такого в довіднику немає' });
        return;
      }
      answer(200, presentDoc(doc, glossary.terms, compendium));
      return;
    }
    void serveFile(req, response, connected.size, demo);
  };

  // Everything a screen may ask for, one handler each (F-196). The compiler counts them:
  // a message of the protocol without a handler does not build.
  const game: Game = {
    log, state, compendium, demo,
    connected, send, broadcastAll, publish,
    sheets, companions, restPlans, effectsOf, ownerOf, partyNames, rawOf, rawLines, characterFileChanged, fileWritten,
    combat, broadcastCombat, broadcastSheets, nextTurnOf, table, enemyProfiles, kit,
    ships, crew, shipSummary, shipSummaries, shipsMessage, broadcastRoleCards,
    npcs, broadcastNpcs, weatherChanged, handouts, sendHandouts, chat, sendChat,
    levelCall, broadcastLevelCall, describeDraft, questions, broadcastQuestions,
    homebrewItems, homebrewFileMessage, readHomebrew, matchHomebrew, refreshParts, glossary, catalog,
    repoDir, stateDir, tableDir, homebrewDir, charactersDir, companionsDir, deploymentsDir, shipsDir,
    bundleDir: () => options.saveDir ?? saveDir(repoDir, process.env, demo),
    get weather() { return weather; },
    set weather(next) { weather = next; },
    get homebrew() { return homebrew; },
    set homebrew(next) { homebrew = next; },
    get termIndex() { return termIndex; },
    set termIndex(next) { termIndex = next; },
    closing: false,
  };
  const handlers: Handlers = {
    ...combatHandlers(game),
    ...encounterHandlers(game),
    ...itemsHandlers(game),
    ...spaceHandlers(game),
    ...talkHandlers(game),
    ...sceneHandlers(game),
    ...levelsHandlers(game),
    ...sessionHandlers(game),
    ...changeHandlers(game),
  };

  // A browser may connect only from a page of this server, by its IP address; and no
  // screen sends more than a few kilobytes at once (F-070).
  const ws = new WebSocketServer({
    server: http,
    maxPayload: MAX_MESSAGE_BYTES,
    // Off on purpose: iPhones (see compress.ts, F-197).
    perMessageDeflate: false,
    verifyClient: ({ origin, req }: { origin: string; req: IncomingMessage }) =>
      isAllowedHost(req.headers.host) && isSameOrigin(origin === '' ? undefined : origin, req.headers.host),
  });

  ws.on('connection', (socket: WebSocket, request: IncomingMessage) => {
    let id: string | null = null;
    const local = isLoopback(request.socket.remoteAddress);
    // A socket error — a message over the size limit, a torn connection — closes that one
    // socket; unheard, it would be thrown and take the whole server with it (F-070).
    socket.on('error', (error) => console.error('  Помилка зʼєднання:', error.message));

    socket.on('message', (raw: Buffer) => {
      // A message that trips over a bug is refused — it never takes the session down (F-070).
      try {
        handle(raw);
      } catch (error) {
        console.error('  Помилка повідомлення:', (error as Error).message);
        send(socket, { type: 'error', text: 'сервер не зміг обробити це повідомлення' });
      }
    });

    const handle = (raw: Buffer): void => {
      let data: unknown;
      try {
        data = JSON.parse(raw.toString('utf8'));
      } catch {
        send(socket, { type: 'error', text: 'не JSON' });
        return;
      }

      // Until a client has said hello, only a greeting is accepted
      if (id === null) {
        const hello = parseHello(data);
        if (hello === null) {
          send(socket, { type: 'error', text: 'не зрозумів привітання' });
          return;
        }
        // The GM screen opens only on the computer the server runs on: anyone else on
        // the wifi could otherwise call themselves the GM (F-070).
        if (hello.role === 'gm' && !local) {
          send(socket, { type: 'refused', reason: 'екран майстра відкривається лише на компʼютері, де запущено сервер' });
          return;
        }
        id = randomUUID();
        connected.set(id, {
          id,
          role: hello.role,
          ...(hello.character === undefined ? {} : { character: hello.character }),
          since: Date.now(),
          socket,
        });
        send(socket, {
          type: 'welcome',
          me: id,
          clients: list(),
          session: log.sessionNumber,
          ...(demo ? { demo: true } : {}),
        });
        send(socket, { type: 'companions', companions, rules: companionRuleText });
        send(socket, { type: 'homebrew', items: homebrewItems, problems: homebrew.problems });
        if (hello.role === 'gm') send(socket, homebrewFileMessage());
        send(socket, { type: 'state', characters: state.all(), companions: state.companions() });
        sendHandouts({ socket, role: hello.role, ...(hello.character === undefined ? {} : { character: hello.character }) });
        sendChat({ socket, role: hello.role, ...(hello.character === undefined ? {} : { character: hello.character }) });
        send(socket, shipsMessage());
        if (hello.role !== 'gm') send(socket, roleCardFor(hello.character));
        send(socket, { type: 'npcs', npcs: npcs.view(hello.role === 'gm' ? 'gm' : 'player') });
        send(socket, { type: 'weather', weather: weatherFor(hello.role) });
        if (hello.role === 'gm') send(socket, { type: 'scene-notes', notes: sceneNotes() });
        if (hello.role === 'gm') send(socket, { type: 'raw-notes', notes: rawNotes(rawLines, rawName) });
        send(socket, levelCallFor({ role: hello.role, ...(hello.character === undefined ? {} : { character: hello.character }) }));
        send(socket, questionsFor({ role: hello.role, ...(hello.character === undefined ? {} : { character: hello.character }) }));
        if (hello.role === 'gm' && sheetProblems.size > 0) send(socket, sheetProblemsMessage());
        if (hello.role === 'gm' && hotProblem !== null) send(socket, { type: 'hot', reload: false, problem: hotProblem });
        send(socket, { type: 'sheets', sheets });
        send(socket, { type: 'glossary', terms: glossary.terms });
        send(socket, { type: 'briefs', briefs, exhaustion, conditions: conditionNames() });
        // Who the character is (F-177): the same profile paper prints (F-144). A player
        // is sent their own biography, the GM the whole party's — it is read on a tab of
        // its own, never on the main screen, as the owner asked.
        const profiles = profilesForPrint(charactersDir);
        send(socket, {
          type: 'profiles',
          profiles: hello.role === 'gm' || hello.character === undefined
            ? profiles
            : Object.fromEntries(Object.entries(profiles).filter(([slug]) => slug === hello.character)),
        });
        // The fight comes with the greeting: a reloaded page must not lose the queue.
        send(socket, combatFor(hello.role));
        send(socket, { type: 'counts', counts: table.counts });
        // The GM's feed comes from the log, not from what this page happened to see.
        if (hello.role === 'gm') {
          const lines = log.read();
          send(socket, {
            type: 'history',
            events: lines.events.slice(-HISTORY_LIMIT),
            fights: summarizeFights(lines.events, lines.combat, sheets, compendium),
          });
          send(socket, { type: 'glossary-index', rows: termIndex });
        }
        broadcastClients();
        return;
      }

      const who = connected.get(id);
      if (who === undefined) return;

      const authorOf = (): Author => ({
        kind: who.role === 'gm' ? 'gm' : 'player',
        id: who.id,
        ...(who.character === undefined ? {} : { character: who.character }),
      });
      // One handler for each message (F-196); anything unknown is refused by the plain
      // change, as it always was, in words.
      const kind = (data as { type?: unknown } | null)?.type;
      const known = typeof kind === 'string' && Object.hasOwn(handlers, kind) ? (kind as ClientKind) : 'intent';
      handlers[known]({ data, kind: known, socket, who, authorOf });
    };

    socket.on('close', () => {
      if (id !== null && connected.delete(id)) broadcastClients();
    });
  });

  // A taken port is an answer, not a crash (F-216): ws repeats the server's error on itself,
  // and an error nobody listens to there used to end the process with a stack trace.
  await new Promise<void>((done, fail) => {
    ws.once('error', fail);
    http.listen(port, () => {
      ws.off('error', fail);
      done();
    });
  });
  // Port 0: the kernel picks one, on every address at once. On macOS it can pick a port
  // that another program holds on 127.0.0.1 only (PhpStorm keeps 63342 there), and then
  // whoever knocks on 127.0.0.1 reaches that program, not us. Take another one (F-150).
  for (let attempt = 0; port === 0 && attempt < 5 && !(await reachesItself(http, listeningPort(http))); attempt++) {
    await new Promise<void>((done) => http.close(() => done()));
    await new Promise<void>((done) => http.listen(0, done));
  }

  // Port 0 means the kernel picked a free port; the tests need the real number.
  const address = http.address();
  const actualPort = typeof address === 'object' && address !== null ? address.port : port;

  return {
    port: actualPort,
    connectedCount: () => connected.size,
    state,
    get sessionNumber() {
      return log.sessionNumber;
    },
    close: () =>
      new Promise<void>((done) => {
        // Stop taking connections first: a screen that knocked while the sockets were
        // already gone but the port still open got a page instead of a socket (F-150).
        http.close(() => done());
        for (const { socket } of connected.values()) socket.terminate();
        ws.close();
      }),
  };
}

function listeningPort(server: NetServer): number {
  const address = server.address();
  return typeof address === 'object' && address !== null ? address.port : 0;
}

/** Whether a connection to 127.0.0.1 on this port arrives at this very server. */
export function reachesItself(server: NetServer, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const arrived = new Set<number>();
    const seen = (socket: Socket): void => {
      if (socket.remotePort !== undefined) arrived.add(socket.remotePort);
    };
    server.on('connection', seen);
    const probe = connect(port, '127.0.0.1');
    const finish = (ok: boolean): void => {
      clearTimeout(timer);
      server.off('connection', seen);
      probe.destroy();
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), 2000);
    probe.on('error', () => finish(false));
    probe.on('connect', () => {
      const started = Date.now();
      const check = (): void => {
        if (arrived.has(probe.localPort ?? -1)) finish(true);
        else if (Date.now() - started > 1000) finish(false);
        else setTimeout(check, 5);
      };
      check();
    });
  });
}

async function serveFile(
  req: IncomingMessage,
  response: ServerResponse,
  connectedCount: number,
  demo: boolean,
): Promise<void> {
  const rawText = (req.url ?? '/').split('?')[0] ?? '/';
  // Cyrillic paths arrive percent-encoded (%D0%B7...), so decode before matching.
  // The health route itself stays Latin: it is protocol, not interface.
  let path: string;
  try {
    path = decodeURIComponent(rawText);
  } catch {
    response.writeHead(400).end('погана адреса');
    return;
  }

  if (path === '/health') {
    response.writeHead(200, { 'content-type': TYPES['.json'] as string });
    // Whether this is a demo: a second launcher asks before starting (F-216).
    response.end(JSON.stringify({ alive: true, connectedNow: connectedCount, demo }));
    return;
  }

  // normalize strips ../ so a request cannot climb out of the site folder.
  const relative = normalize(path === '/' ? 'index.html' : path.replace(/^\/+/, ''));
  if (relative.startsWith('..')) {
    response.writeHead(403).end('не можна');
    return;
  }

  const file = join(SITE_ROOT, relative);
  try {
    const i = await stat(file);
    if (!i.isFile()) throw new Error('не файл');
    const body = await readFile(file);
    const type = TYPES[extname(file)] ?? 'application/octet-stream';
    // A page's own inline scripts (the demo grid) are allowed by their hash, nothing else.
    if (extname(file) === '.html') {
      const hashes = inlineScriptHashes(body.toString('utf8'));
      response.setHeader('content-security-policy', securityHeaders(req.headers.host, hashes)['content-security-policy'] as string);
    }
    respond(req, response, 200, { 'content-type': type }, body);
  } catch {
    response.writeHead(404, { 'content-type': TYPES['.html'] as string });
    response.end(
      '<meta charset="utf-8"><p style="font:16px system-ui;padding:2rem">' +
        'Сторінку не збудовано. Запусти ВСТАНОВИТИ.bat, потім ЗАПУСТИТИ.bat.</p>',
    );
  }
}

/** Says why no second server starts, and opens the running one's page when that is the answer (F-216). */
function refuse(decision: Decision, port: number): void {
  console.log('');
  for (const line of decision.lines) console.log(`  ${line}`);
  if (decision.open !== null) {
    const url = `http://localhost:${String(port)}${decision.open}`;
    console.log(`  ${url}`);
    openInBrowser(url);
  }
  console.log('');
  process.exitCode = PORT_TAKEN;
}

/** Command-line entry: start the server and print how to connect to it. */
export async function main(): Promise<void> {
  const port = Number(process.env['HOLOTABLE_PORT'] ?? DEFAULT_PORT);
  const demo = process.env['HOLOTABLE_DEMO'] === '1';
  const want = { demo, open: process.env['HOLOTABLE_OPEN'] ?? '', port };
  // A second double-click (F-216): the port is asked about before anything is read or wiped.
  // Port 0 is the tests' — the system picks a free one, there is nothing to ask.
  if (port !== 0) {
    const holder = await whoHolds(port);
    if (holder.kind !== 'free') {
      refuse(secondStart(want, holder), port);
      return;
    }
  }
  let server: Server;
  try {
    server = await start(port, demo ? demoOptions(ROOT) : {});
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
    // Taken in the moment between the question and the start: two launches at once.
    const holder = await whoHolds(port);
    refuse(secondStart(want, holder.kind === 'free' ? { kind: 'other' } : holder), port);
    // The started half (its timers) must not keep the window from closing; the words above
    // get a moment to reach a Windows console first, its writes are not synchronous.
    setTimeout(() => process.exit(PORT_TAKEN), 300).unref();
    return;
  }
  const address = localAddress();

  console.log('');
  console.log('  Сервер працює.');
  if (demo) {
    console.log('  Це ДЕМО: зміни йдуть в окремий журнал і зникають при наступному запуску.');
    console.log('  Справжні сесії в state/events/ не зачеплені.');
  }
  console.log('');
  console.log(`  Екран майстра:   http://localhost:${server.port}/?as=gm`);
  if (address === null) {
    console.log('');
    console.log('  Ноутбук не підключений до мережі, тому телефони сервер не побачать.');
    console.log('  Увімкни wifi або роздай точку доступу й запусти ще раз.');
  } else {
    // Where the QR leads. The look gallery (F-189) sends phones straight to itself.
    const phone = process.env['HOLOTABLE_PHONE'] ?? '';
    const url = `http://${address}:${server.port}${phone.startsWith('/') ? phone : '/'}`;
    console.log(`  Для телефонів:   ${url}`);
    console.log('');
    console.log(await qrForTerminal(url));
    console.log('  Гравці сканують QR. Той самий wifi, що й ноутбук.');
  }
  const what = process.env['HOLOTABLE_OPEN'];
  if (what !== undefined && what !== '') {
    openInBrowser(`http://localhost:${server.port}${what}`);
  }

  console.log('');
  console.log('  Зупинити: Ctrl+C');
}
