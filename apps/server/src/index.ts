// Application server: serves the page to the local network and keeps everyone
// connected aware of who else is online.
//
// One process, one port, no database. Game state is not here yet — it arrives
// with the event log (F-019). For now the server proves the main thing: several
// devices on the local network see the same thing in real time.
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
  parseIntent,
  parseRest,
  parseCombatRoll,
  parseCombatTurn,
  parseCombatEnd,
  parseEnemiesAdd,
  parseEnemyDamage,
  parseEnemyRemove,
  parseEnemyConditions,
  parseEnemyEffects,
  parseNpcRemove,
  parseNpcSet,
  parseWeatherSet,
  parseWeatherRoll,
  rebaseNpc,
  type SceneNote,
  type WeatherNow,
  ATTITUDE_BRIEF_KEY,
  HELP_BRIEF_KEY,
  parseAttackRoll,
  parseDeathSave,
  deathSaveOutcome,
  deathSavesOf,
  DEATH_SAVES_LIMIT,
  type CharacterState,
  combatForPlayer,
  parseCountsSet,
  type Author,
  type Client,
  type FromServer,
  type PrintData,
  type TermKind,
  type HolotableEffect,
  type GameEvent,
  effectsAfter,
  effectsAtRound,
  itemKey,
  itemsLeft,
  parseUseItem,
  parseDropItem,
  parseThrowItem,
  parseHomebrewSet,
  parseUseFeature,
  spendFeature,
  parseChatSend,
  chatFor,
  chatSelf,
  CHAT_GM,
  parseHandoutSend,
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
  type ShipSummary,
  type RoleCard,
  nextTurnRound,
  handoutsFor,
  type Handout,
  type ChatLine,
  type ChatMessage,
  type HandoutLine,
  type HandoutWithdrawn,
  parseHandoutWithdraw,
  parseNpcUse,
  parseNpcUseUndo,
  effectsFrom,
  featureSource,
  sessionCommitMessage,
  rebase,
  parseGlossarySet,
  HISTORY_LIMIT,
  creditsOf,
  inventoryOf,
  parseCombatNote,
  parseCombatStart,
  parseEnemyShipsAdd,
  parseRawChoice,
  parseRawUndo,
  parseLevelCall,
  parseLevelDraft,
  parseAsk,
  parseAnswer,
  type QuestionsMessage,
  type LevelCallMessage,
  type LevelUpChoice,
  type RawEvent,
  type SheetSummary,
  type CatalogKind,
  type CatalogRow,
} from '@holotable/protocol';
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
import { loadHomebrew, itemsOf, homebrewFile, homebrewDefs, homebrewCandidates, saveHomebrewItem } from './homebrew.js';
import type { RawCharacter } from '../../../packages/schema/src/rawCharacter.js';
import { choiceChanges, companionLevelChanges, companionPlanFor, levelUpChanges, planFor, rawNotes, reconcileRaw, undoRaw, writeRaw } from './rawWrites.js';
import { LevelCall } from './levelCall.js';
import { Questions } from './questions.js';
import { loadModifications, partsOf, type HomebrewPart } from './parts.js';
import { rankChanges, rankPlan, tierChanges, tierPlan } from './shipLevels.js';
import { readCharacter, readCompanion, readDeployment, readFolder, readShip } from './sheetFiles.js';
import { computeSummaries, summaryFrom, computeRestPlans, applyRest, checkHitDice, checkFeatureUses, computeCompanions, companionsForPrint, companionRules, profilesForPrint } from './sheets.js';
import { buildDescriptions } from './descriptions.js';
import {
  partyProfile, encounterBudget, pickEnemies, monsterProfile, DIFFICULTIES,
  THEMES, GOALS, GOAL_SHAPE, GOAL_WIN, applyGoal, partyGaps, healingKit, GAP_UK,
  type Difficulty, type EnemyProfile, type Goal, type PartyKit,
  shipPartyProfile, crewGaps, CREW_GAP_UK, enemyShipProfiles, fittingShips, inSpaceWords, parseShipKey,
  type CrewSeat, type CrewGaps,
} from '../../../packages/engine/src/index.js';
import { catalogRows } from './catalog.js';
import { localAddress, qrForTerminal } from './network.js';
import { openInBrowser } from './open-browser.js';
import { commitState } from './git.js';
import { saveDir, writeSessionBundle } from './handoff.js';
import { findPicture, listStory, readStory, storyDir, storySources } from './story.js';
import { loadGlossary, loadSummaries, saveGlossary } from './glossary.js';
import { loadTable, saveTable } from './table.js';
import { buildTermCatalog, buildTermIndex, searchCatalog, shipTerms } from './termIndex.js';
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
import { restSummary } from '../../../packages/engine/src/rest.js';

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

interface Connected extends Client {
  socket: WebSocket;
}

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

/** Said to the GM when the demo's session is closed: nothing went to git, on purpose. */
export const DEMO_NOT_SAVED = 'це демо — у git не зберігається, справжні сесії не зачеплені';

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
    broadcastAll({ type: 'sheets', sheets });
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
  const broadcastLevelCall = (): void => {
    for (const c of connected.values()) send(c.socket, levelCallFor(c));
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
    broadcastAll({ type: 'sheets', sheets });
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
  let closing = false;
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
  const broadcastCombat = (): void => {
    for (const c of connected.values()) send(c.socket, combatFor(c.role));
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
      broadcastAll({ type: 'sheets', sheets });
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
      response.writeHead(200, { 'content-type': TYPES['.json'] as string, 'cache-control': 'no-store' });
      response.end(JSON.stringify(data));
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
      const answer = (code: number, body: unknown): void => {
        response.writeHead(code, { 'content-type': TYPES['.json'] as string, 'cache-control': 'no-store' });
        response.end(JSON.stringify(body));
      };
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
      const answer = (code: number, body: unknown): void => {
        response.writeHead(code, { 'content-type': TYPES['.json'] as string, 'cache-control': 'no-store' });
        response.end(JSON.stringify(body));
      };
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
      const answer = (code: number, body: unknown): void => {
        response.writeHead(code, { 'content-type': TYPES['.json'] as string, 'cache-control': 'no-store' });
        response.end(JSON.stringify(body));
      };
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
      const answer = (code: number, body: unknown): void => {
        response.writeHead(code, { 'content-type': TYPES['.json'] as string, 'cache-control': 'no-store' });
        response.end(JSON.stringify(body));
      };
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
      response.writeHead(scenario === null ? 404 : 200, { 'content-type': TYPES['.json'] as string, 'cache-control': 'no-store' });
      response.end(JSON.stringify(scenario === null
        ? { error: 'сценарій тестової сесії є лише в демо' }
        : { name: scenario.name, scenes: scenario.scenes, problems: scenarioData.problems }));
      return;
    }
    if (url.pathname === '/api/search') {
      const only = url.searchParams.get('type') ?? undefined;
      const hits = searchReference(
        compendium, url.searchParams.get('q') ?? '', glossary.terms, termIndex,
        isContentType(only) ? only : undefined,
      );
      response.writeHead(200, { 'content-type': TYPES['.json'] as string });
      response.end(JSON.stringify(hits));
      return;
    }
    // The reference as lists for the GM's tabs (F-122): built once per kind, then served.
    if (url.pathname === '/api/catalog') {
      const of = url.searchParams.get('of');
      if (of !== 'monsters' && of !== 'items' && of !== 'powers') {
        response.writeHead(404, { 'content-type': TYPES['.json'] as string });
        response.end(JSON.stringify({ error: 'такого списку немає' }));
        return;
      }
      catalogs[of] ??= catalogRows(compendium, of);
      response.writeHead(200, { 'content-type': TYPES['.json'] as string });
      response.end(JSON.stringify(catalogs[of]));
      return;
    }
    if (url.pathname === '/api/term') {
      const kind = url.searchParams.get('kind') ?? '';
      const hit = isTermKind(kind) ? resolveTerm(compendium, kind, url.searchParams.get('name') ?? '', glossary.terms) : null;
      response.writeHead(hit === null ? 404 : 200, { 'content-type': TYPES['.json'] as string });
      response.end(JSON.stringify(hit ?? { error: 'такого в довіднику немає' }));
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
        response.writeHead(404, { 'content-type': TYPES['.json'] as string });
        response.end(JSON.stringify({ error: 'такого в довіднику немає' }));
        return;
      }
      response.writeHead(200, { 'content-type': TYPES['.json'] as string });
      response.end(JSON.stringify(presentDoc(doc, glossary.terms, compendium)));
      return;
    }
    void serveFile(req, response, connected.size);
  };

  // A browser may connect only from a page of this server, by its IP address; and no
  // screen sends more than a few kilobytes at once (F-070).
  const ws = new WebSocketServer({
    server: http,
    maxPayload: MAX_MESSAGE_BYTES,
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
      const kind = (data as { type?: unknown }).type;

      // What happened on a turn that left no trace (F-183): the GM's own words, after
      // the fact. The app never guesses them (ADR 0007).
      if (kind === 'combat-note') {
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
        return;
      }

      // The fight (F-054). The GM runs it: starts it, moves the turn, ends it. A roll is
      // the one thing a player sends, and only for their own character — with the GM
      // able to type it for whoever is not at the table.
      if (kind === 'combat-start' || kind === 'combat-turn' || kind === 'combat-end') {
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
          if (typeof result !== 'string' && weather?.clearQueue(authorOf(), 'кінець бою') != null) weatherChanged();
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
            // And the weather the dice queued for this round turns now (F-072): the GM
            // rolled it a round ago and should not have to remember it mid-fight.
            if (weather?.roundStarted({ kind: 'system', id: 'system' }, round) != null) weatherChanged();
          }
        }
        if (typeof result === 'string') {
          send(socket, { type: 'refused', reason: result });
          return;
        }
        broadcastCombat();
        return;
      }

      // Who counts for whom (F-064). The GM decides it, everyone is told, and the fight
      // is re-sent because every fighter carries their own answer to this question.
      if (kind === 'counts-set') {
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
        return;
      }

      // Enemies from the bestiary (F-055): the GM's alone to bring in, hurt and send off.
      // A thing thrown at the enemy (F-149): a grenade, a detonator. The player spends
      // it like any other consumable (F-098, F-104) and types the sum they rolled; the
      // app carries that number and the item's own line to the GM, who decides who it
      // caught. Nothing is worked out here and nobody takes damage by itself (ADR 0007).
      if (kind === 'throw-item') {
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
        const known = homebrew.items.get(itemKey(thrown.item));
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
        return;
      }

      // The GM has dealt with the throw: the note comes off the table (F-149).
      if (kind === 'throw-done') {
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
        return;
      }

      if (kind === 'enemies-add' || kind === 'enemy-damage' || kind === 'enemy-remove'
        || kind === 'enemy-conditions' || kind === 'enemy-effects' || kind === 'enemy-ships-add') {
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
        return;
      }

      // The phone's turn (F-057): an attack roll and "turn over". A player for their own
      // character only; the GM for anyone.
      if (kind === 'attack-roll') {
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
        return;
      }
      // A death saving throw (F-058): the owner or the GM, only at 0 hit points. The book
      // decides what it does; the GM decides what three failures mean.
      // Using a homebrew item (F-067): one less of it, and its effects on — in one event,
      // written together or not at all. The player uses their own; the GM may use anyone's,
      // or put an item's effects on without using one up.
      if (kind === 'drop-item') {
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
        return;
      }

      if (kind === 'use-item') {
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
        return;
      }

      if (kind === 'death-save') {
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
        return;
      }

      if (kind === 'turn-done') {
        const done = combat.turnDone(authorOf(), who.role === 'player' ? who.character : undefined);
        if (typeof done === 'string') {
          send(socket, { type: 'refused', reason: done });
          return;
        }
        broadcastCombat();
        return;
      }

      if (kind === 'combat-roll') {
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
        return;
      }

      // A rest is one announcement at the table, so it is one message for the whole
      // party — and only the GM gets to make it.
      if ((data as { type?: unknown }).type === 'rest') {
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
        return;
      }

      // Closing a session: roll the log over first, then commit. The rollover is the part
      // that must not fail — a missing git cannot be allowed to keep the table from
      // starting the next session — so git only gets to report how it went.
      if ((data as { type?: unknown }).type === 'close-session') {
        if (who.role !== 'gm') {
          send(socket, { type: 'refused', reason: 'сесію закриває майстер' });
          return;
        }
        if (closing) {
          send(socket, { type: 'refused', reason: 'сесія вже закривається' });
          return;
        }
        closing = true;
        const closed = log.sessionNumber;
        const events = log.read().events.length;
        // The scene belongs to the evening that is ending (F-085): whoever is still in it
        // goes now, with a line in THIS session's log, so neither the GM's screen nor a
        // player's phone carries last month's merchant into the next game.
        if (npcs.count > 0) {
          npcs.clear({ kind: 'system', id: 'system' });
          broadcastNpcs();
        }
        // The weather of the evening goes out with it (F-086): otherwise the next game
        // would start with last month's rain in everybody's numbers and nothing in the
        // new log to say why.
        if (weather !== null) {
          // A queued switch goes out with the evening too (F-072), and before the sky
          // itself, so the new log reads in the order things happened.
          const dropped = weather.clearQueue({ kind: 'system', id: 'system' }, 'кінець сесії') !== null;
          if (weather.on) weather.set({ kind: 'system', id: 'system' }, null);
          if (dropped || weather.on === false) weatherChanged();
        }
        const opened = log.next();
        // The one file to take away (F-180). Written BEFORE git is even asked, and
        // whatever git then answers: a failed commit is exactly the moment this file is
        // the only copy of the evening, so it must never be the thing that is skipped.
        const bundle = writeSessionBundle(stateDir, options.saveDir ?? saveDir(repoDir, process.env, demo), closed);
        if (bundle.made) console.log(`  Сесію ${closed} збережено одним файлом: ${bundle.file}`);
        else console.log(`  Увага: файл сесії не записався — ${bundle.reason}`);
        const saving = demo
          ? Promise.resolve({ saved: false as const, reason: DEMO_NOT_SAVED })
          : commitState(repoDir, stateDir, sessionCommitMessage(closed, events));
        void saving
          .catch((error: unknown) => ({ saved: false as const, reason: String(error) }))
          .then((save) => {
            closing = false;
            broadcastAll({ type: 'session-closed', closed, opened, events, save, bundle });
          });
        return;
      }

      // A word in the glossary (F-033): the GM edits, the file is written, and every
      // screen gets the new glossary at once.
      // Finding any compendium term to translate (F-052). Read-only, GM only.
      // The fight generator (F-079): a proposal, never a change. Nothing reaches the
      // fight until the GM presses the button that puts them there — the ordinary "add enemies".
      if ((data as { type?: unknown }).type === 'generate-encounter') {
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
        return;
      }

      if ((data as { type?: unknown }).type === 'glossary-search') {
        if (who.role !== 'gm') {
          send(socket, { type: 'refused', reason: 'глосарій править майстер' });
          return;
        }
        const q = String((data as { q?: unknown }).q ?? '').slice(0, 100);
        send(socket, { type: 'glossary-found', q, rows: searchCatalog(catalog, q, glossary.terms) });
        return;
      }

      // A feature's effect (F-069): "Motivating Diplomat" — the scholar and the allies the
      // GM ticked as within 10 feet get its bonus. The GM decides, because the app has no
      // map. Using it again first takes the old one off everyone: Critical Analysis is on
      // one target at a time.
      // A handout (F-071): the GM writes it, the log keeps it, and each screen gets the
      // list it may read — a note for one player never reaches another's phone.
      // The ship (F-060): the GM deals damage — shields first, then the hull — and
      // repairs; every screen sees it at once. Players do not write ship state: what
      // their stations do with it comes with space combat (F-063).
      if (kind === 'ship-damage' || kind === 'ship-set' || kind === 'ship-turn' || kind === 'ship-destruction-save' || kind === 'ship-power') {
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
        return;
      }

      // Stations (F-061): the GM seats people and frees seats; the player at a station
      // gets their card on their phone. Players do not seat themselves — at the table
      // it is the GM who says who flies and who shoots.
      if (kind === 'crew-set') {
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
        return;
      }

      // A message at the table (F-187). Who may write it: anyone who is IN the
      // conversation — the GM to players, a player to the GM, players to each other. A
      // player cannot write themselves into somebody else's conversation, and cannot
      // write as somebody else: the author is taken from the connection, never from the
      // message.
      if (kind === 'chat-send') {
        const sent = parseChatSend(data);
        if (typeof sent === 'string') {
          send(socket, { type: 'refused', reason: sent });
          return;
        }
        const self = chatSelf(who.role === 'gm' ? 'gm' : 'player', who.character);
        if (self === null) {
          send(socket, { type: 'refused', reason: 'ти підключився без персонажа' });
          return;
        }
        if (!sent.members.includes(self)) {
          send(socket, { type: 'refused', reason: 'писати можна лише в розмову, де ти сам' });
          return;
        }
        const party = state.party();
        const strangers = sent.members.filter((m) => m !== CHAT_GM && !party.includes(m));
        if (strangers.length > 0) {
          send(socket, { type: 'refused', reason: `немає таких гравців: ${strangers.join(', ')}` });
          return;
        }
        const message: ChatMessage = {
          type: 'chat.message', id: randomUUID(), at: Date.now(), author: authorOf(),
          members: sent.members, text: sent.text,
        };
        log.append(message);
        chat.push(message);
        // Only the members hear it; everyone else is not told that anything happened.
        for (const c of connected.values()) {
          const them = chatSelf(c.role === 'gm' ? 'gm' : 'player', c.character);
          if (them !== null && sent.members.includes(them)) sendChat(c);
        }
        return;
      }

      if (kind === 'handout-send') {
        if (who.role !== 'gm') {
          send(socket, { type: 'refused', reason: 'роздатки надсилає майстер' });
          return;
        }
        const sent = parseHandoutSend(data);
        if (typeof sent === 'string') {
          send(socket, { type: 'refused', reason: sent });
          return;
        }
        const party = state.party();
        const strangers = sent.to.filter((slug) => !party.includes(slug));
        if (strangers.length > 0) {
          send(socket, { type: 'refused', reason: `немає таких гравців: ${strangers.join(', ')}` });
          return;
        }
        const handout: Handout = {
          id: randomUUID(), at: Date.now(), author: authorOf(), type: 'handout.sent',
          title: sent.title, text: sent.text, to: sent.to,
          ...(sent.mono === true ? { mono: true } : {}),
          ...(sent.picture === undefined ? {} : { picture: sent.picture }),
        };
        log.append(handout);
        // The line on disk carries no session number; the copy the screens get does, and
        // it is the one the log would give back on the next read (F-170).
        handouts.push({ ...handout, session: log.sessionNumber });
        for (const c of connected.values()) sendHandouts(c);
        return;
      }

      // Taking a handout back (F-105): a line of its own; the one sent stays in the log.
      if (kind === 'handout-withdraw') {
        if (who.role !== 'gm') {
          send(socket, { type: 'refused', reason: 'роздатки відкликає майстер' });
          return;
        }
        const back = parseHandoutWithdraw(data);
        if (typeof back === 'string') {
          send(socket, { type: 'refused', reason: back });
          return;
        }
        if (!handouts.some((h) => h.type === 'handout.sent' && h.id === back.handout)) {
          send(socket, { type: 'refused', reason: 'такої роздатки немає' });
          return;
        }
        const line: HandoutWithdrawn = {
          id: randomUUID(), at: Date.now(), author: authorOf(), type: 'handout.withdrawn', handout: back.handout, from: back.from,
        };
        log.append(line);
        handouts.push(line);
        for (const c of connected.values()) sendHandouts(c);
        return;
      }

      // Weather (F-086): the GM turns it, everyone sees it, and every sheet is computed
      // again — the numbers move for the whole party at once and move back when it ends.
      if (kind === 'weather-set') {
        if (who.role !== 'gm') {
          send(socket, { type: 'refused', reason: 'погоду перемикає майстер' });
          return;
        }
        const wanted = parseWeatherSet(data);
        if (typeof wanted === 'string') {
          send(socket, { type: 'refused', reason: wanted });
          return;
        }
        if (weather === null) {
          send(socket, { type: 'refused', reason: 'погода ще не готова' });
          return;
        }
        const turned = weather.set(authorOf(), wanted.weather);
        if (typeof turned === 'string') {
          send(socket, { type: 'refused', reason: turned });
          return;
        }
        weatherChanged();
        return;
      }

      // The weather's timer (F-072): the dice are the owner's home rule, and the GM
      // rolls them at the table — the app only applies what the number means and keeps
      // the line in the log, so the table can see why the sky turned.
      if (kind === 'weather-roll') {
        if (who.role !== 'gm') {
          send(socket, { type: 'refused', reason: 'за погоду кидає майстер' });
          return;
        }
        const rolled = parseWeatherRoll(data);
        if (typeof rolled === 'string') {
          send(socket, { type: 'refused', reason: rolled });
          return;
        }
        if (weather === null) {
          send(socket, { type: 'refused', reason: 'погода ще не готова' });
          return;
        }
        const done = weather.roll(authorOf(), rolled.why, rolled.value, combat.view()?.round ?? null);
        if (typeof done === 'string') {
          send(socket, { type: 'refused', reason: done });
          return;
        }
        weatherChanged();
        return;
      }

      // The scene's NPCs (F-085): the GM's alone to add, change and send away. A player
      // gets the names of those the GM has shown, and nothing else.
      // A thing used on an NPC (F-106): one less of it for the character, and a modifier
      // on the NPC that says who and what — without a number, which is the GM's call.
      if (kind === 'npc-use') {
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
        return;
      }

      if (kind === 'level-call' || kind === 'level-confirm' || kind === 'level-cancel') {
        if (who.role !== 'gm') {
          send(socket, { type: 'refused', reason: 'рівень оголошує й підтверджує майстер' });
          return;
        }
        if (kind === 'level-call') {
          const asked = parseLevelCall(data);
          if (typeof asked === 'string') {
            send(socket, { type: 'refused', reason: asked });
            return;
          }
          const unknown = asked.characters.filter((c) => sheets[c] === undefined);
          if (unknown.length > 0) {
            send(socket, { type: 'refused', reason: `таких персонажів немає: ${unknown.join(', ')}` });
            return;
          }
          const refused = levelCall.start(authorOf(), asked.characters);
          if (refused !== null) send(socket, { type: 'refused', reason: refused });
        } else if (kind === 'level-cancel') {
          levelCall.end(authorOf(), 'cancelled');
        } else {
          const problems: string[] = [];
          for (const entry of levelCall.entries(rawLines, describeDraft)) {
            const choice = levelCall.draftOf(entry.character);
            if (entry.status !== 'chosen' || choice === undefined) continue;
            const raw = rawOf(entry.character);
            const planned = raw === null ? { refused: 'файл персонажа не читається' } : choiceChanges(raw, compendium, choice);
            const written = 'refused' in planned
              ? planned
              : writeRaw(charactersDir, log, entry.character, planned.changes, planned.text, authorOf());
            if ('refused' in written) {
              problems.push(`${sheets[entry.character]?.name ?? entry.character}: ${written.refused}`);
              continue;
            }
            rawLines.push(written);
            characterFileChanged(entry.character);
          }
          if (levelCall.entries(rawLines, describeDraft).every((e) => e.status === 'done')) levelCall.end(authorOf(), 'confirmed');
          if (problems.length > 0) send(socket, { type: 'refused', reason: problems.join('; ') });
        }
        broadcastLevelCall();
        return;
      }

      if (kind === 'ask') {
        if (who.role !== 'gm') {
          send(socket, { type: 'refused', reason: 'питає майстер' });
          return;
        }
        const asked = parseAsk(data);
        if (typeof asked === 'string') {
          send(socket, { type: 'refused', reason: asked });
          return;
        }
        const gap = (sheets[asked.character]?.choices ?? []).find((g) => g.text === asked.gap);
        if (gap?.write === undefined) {
          send(socket, { type: 'refused', reason: 'такого пробілу немає, або його не вибрати одним дотиком' });
          return;
        }
        if (questions.asked(asked.character, gap.text)) {
          send(socket, { type: 'refused', reason: 'це вже спитано — чекай відповіді' });
          return;
        }
        questions.ask(authorOf(), { character: asked.character, text: gap.text, choose: gap.choose, write: gap.write });
        broadcastQuestions();
        return;
      }

      if (kind === 'answer') {
        const asked = parseAnswer(data);
        if (typeof asked === 'string') {
          send(socket, { type: 'refused', reason: asked });
          return;
        }
        const question = questions.get(asked.question);
        if (question === undefined || who.role !== 'player' || who.character !== question.character) {
          send(socket, { type: 'refused', reason: 'такого питання тобі немає' });
          return;
        }
        if (!question.write.abilities.includes(asked.ability)) {
          send(socket, { type: 'refused', reason: 'такого варіанта в питанні немає' });
          return;
        }
        const raw = rawOf(question.character);
        const choice = question.write.kind === 'feat-ability'
          ? { kind: 'feat-ability' as const, feat: question.write.feat ?? '', ability: asked.ability }
          : { kind: 'species-ability' as const, ability: asked.ability };
        const planned = raw === null ? { refused: 'файл персонажа не читається' } : choiceChanges(raw, compendium, choice);
        const written = 'refused' in planned
          ? planned
          : writeRaw(charactersDir, log, question.character, planned.changes, planned.text, authorOf());
        if ('refused' in written) {
          send(socket, { type: 'refused', reason: written.refused });
          return;
        }
        rawLines.push(written);
        questions.end(authorOf(), question.id, 'answered');
        characterFileChanged(question.character);
        return;
      }

      if (kind === 'level-draft') {
        if (who.role !== 'player' || who.character === undefined) {
          send(socket, { type: 'refused', reason: 'вибір рівня надсилає гравець зі свого телефона' });
          return;
        }
        const asked = parseLevelDraft(data);
        if (typeof asked === 'string') {
          send(socket, { type: 'refused', reason: asked });
          return;
        }
        const raw = rawOf(who.character);
        const built = raw === null ? { refused: 'файл персонажа не читається' } : levelUpChanges(raw, compendium, asked.choice);
        if ('refused' in built) {
          send(socket, { type: 'refused', reason: built.refused });
          return;
        }
        const refused = levelCall.draft(authorOf(), who.character, asked.choice);
        if (refused !== null) {
          send(socket, { type: 'refused', reason: refused });
          return;
        }
        broadcastLevelCall();
        return;
      }

      if (kind === 'raw-choice' || kind === 'raw-undo') {
        if (who.role !== 'gm') {
          send(socket, { type: 'refused', reason: 'вибір у лист персонажа записує майстер' });
          return;
        }
        let written: RawEvent | { refused: string };
        if (kind === 'raw-choice') {
          const asked = parseRawChoice(data);
          if (typeof asked === 'string') {
            send(socket, { type: 'refused', reason: asked });
            return;
          }
          if (asked.choice.kind === 'companion-level') {
            const summary = companions[asked.character];
            const owner = summary === undefined ? undefined : sheets[summary.owner];
            if (summary === undefined || owner === undefined) {
              send(socket, { type: 'refused', reason: 'такого компаньйона немає' });
              return;
            }
            const rawCompanion = readCompanion(companionsDir, asked.character);
            if (!rawCompanion.ok) {
              send(socket, { type: 'refused', reason: rawCompanion.problem });
              return;
            }
            const planned = companionLevelChanges(rawCompanion.value, owner.details.level, owner.name, compendium, asked.choice);
            const done = 'refused' in planned
              ? planned
              : writeRaw(companionsDir, log, asked.character, planned.changes, planned.text, authorOf(), undefined, 'companion');
            if ('refused' in done) {
              send(socket, { type: 'refused', reason: done.refused });
              return;
            }
            rawLines.push(done);
            fileWritten(done);
            return;
          }
          if (asked.choice.kind === 'ship-tier' || asked.choice.kind === 'deployment-rank') {
            const kind = asked.choice.kind === 'ship-tier' ? 'ship' as const : 'deployment' as const;
            const folder = kind === 'ship' ? shipsDir : deploymentsDir;
            const planFrom = (): ReturnType<typeof tierChanges> => {
              if (asked.choice.kind === 'ship-tier') {
                const ship = readShip(folder, asked.character);
                return ship.ok ? tierChanges(ship.value, compendium, asked.choice) : { refused: ship.problem };
              }
              if (asked.choice.kind !== 'deployment-rank') return { refused: 'невідомий вибір' };
              const sheet = readDeployment(folder, asked.character);
              return sheet.ok ? rankChanges(sheet.value, compendium, asked.choice) : { refused: sheet.problem };
            };
            const planned = planFrom();
            const done = 'refused' in planned
              ? planned
              : writeRaw(folder, log, asked.character, planned.changes, planned.text, authorOf(), undefined, kind);
            if ('refused' in done) {
              send(socket, { type: 'refused', reason: done.refused });
              return;
            }
            rawLines.push(done);
            fileWritten(done);
            return;
          }
          if (sheets[asked.character] === undefined) {
            send(socket, { type: 'refused', reason: 'такого персонажа немає' });
            return;
          }
          const raw = readCharacter(charactersDir, asked.character);
          if (!raw.ok) {
            send(socket, { type: 'refused', reason: raw.problem });
            return;
          }
          const planned = choiceChanges(raw.value, compendium, asked.choice);
          if ('refused' in planned) {
            send(socket, { type: 'refused', reason: planned.refused });
            return;
          }
          written = writeRaw(charactersDir, log, asked.character, planned.changes, planned.text, authorOf());
        } else {
          const asked = parseRawUndo(data);
          if (typeof asked === 'string') {
            send(socket, { type: 'refused', reason: asked });
            return;
          }
          // Each line says which folder its file is in (F-139, F-140).
          const line = rawLines.find((r) => r.id === asked.event);
          const folder = { character: charactersDir, companion: companionsDir, ship: shipsDir, deployment: deploymentsDir }[line?.file ?? 'character'];
          written = undoRaw(folder, log, rawLines, asked.event, authorOf());
        }
        if ('refused' in written) {
          send(socket, { type: 'refused', reason: written.refused });
          return;
        }
        rawLines.push(written);
        fileWritten(written);
        return;
      }

      if (kind === 'npc-use-undo') {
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
        return;
      }

      if (kind === 'npc-set' || kind === 'npc-remove' || kind === 'npcs-clear') {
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
        return;
      }

      if (kind === 'use-feature') {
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
        return;
      }

      // The item editor (F-068): the GM writes one item, everyone's screens get the new
      // list at once — no restart. Effects already on someone stay until they end.
      if (kind === 'homebrew-set') {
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
        homebrew = readHomebrew();
        matchHomebrew();
        // A part described by a homebrew item now gives what the item says (F-088).
        refreshParts();
        broadcastAll({ type: 'sheets', sheets });
        broadcastAll({ type: 'homebrew', items: homebrewItems, problems: homebrew.problems });
        for (const c of connected.values()) if (c.role === 'gm') send(c.socket, homebrewFileMessage());
        return;
      }

      if ((data as { type?: unknown }).type === 'glossary-set') {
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
        termIndex = buildTermIndex(compendium, sheets, SKILLS, next, catalog);
        broadcastAll({ type: 'glossary', terms: next });
        for (const c of connected.values()) {
          if (c.role === 'gm') send(c.socket, { type: 'glossary-index', rows: termIndex });
        }
        return;
      }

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
    };

    socket.on('close', () => {
      if (id !== null && connected.delete(id)) broadcastClients();
    });
  });

  await new Promise<void>((done) => http.listen(port, done));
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
    response.end(JSON.stringify({ alive: true, connectedNow: connectedCount }));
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
    response.writeHead(200, { 'content-type': type });
    response.end(body);
  } catch {
    response.writeHead(404, { 'content-type': TYPES['.html'] as string });
    response.end(
      '<meta charset="utf-8"><p style="font:16px system-ui;padding:2rem">' +
        'Сторінку не збудовано. Запусти ВСТАНОВИТИ.bat, потім ЗАПУСТИТИ.bat.</p>',
    );
  }
}

/** Command-line entry: start the server and print how to connect to it. */
export async function main(): Promise<void> {
  const port = Number(process.env['HOLOTABLE_PORT'] ?? DEFAULT_PORT);
  const demo = process.env['HOLOTABLE_DEMO'] === '1';
  const server = await start(port, demo ? demoOptions(ROOT) : {});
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
    const url = `http://${address}:${server.port}/`;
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
