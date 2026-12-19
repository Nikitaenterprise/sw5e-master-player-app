// The table of handlers (F-196): one function for each message a screen can send.
//
// They used to be one chain of conditions inside `start()`, fifteen hundred lines long. A
// message nobody handled fell through to the end of it and was answered with a refusal
// about something else. Now the table is typed by the protocol itself: add a message to
// `ToServer` and the server does not compile until somebody answers it.
import type { WebSocket } from 'ws';
import type {
  Author, ChatLine, Client, CompanionSummary, FromServer, GameEvent, HandoutLine, HolotableEffect, HomebrewItem,
  LevelCallEnded, LevelUpChoice, RawEvent, SheetSummary, ShipSummary, ToServer,
} from '@holotable/protocol';
import type { Compendium } from '@holotable/compendium';
import type { EnemyProfile, PartyKit, RestKind, RestPlan } from '../../../../packages/engine/src/index.js';
import type { RawCharacter } from '../../../../packages/schema/src/rawCharacter.js';
import type { CombatTracker } from '../combat.js';
import type { CrewStations } from '../crew.js';
import type { Glossary } from '../glossary.js';
import type { Homebrew } from '../homebrew.js';
import type { LevelCall } from '../levelCall.js';
import type { Log } from '../log.js';
import type { SceneNpcs } from '../npcs.js';
import type { Questions } from '../questions.js';
import type { ShipStates } from '../ships.js';
import type { State } from '../state.js';
import type { TableSettings } from '../table.js';
import type { buildTermCatalog, buildTermIndex } from '../termIndex.js';
import type { SceneWeather } from '../weather.js';

export interface Connected extends Client {
  socket: WebSocket;
}

/** Every message but the greeting, which comes before there is anybody to answer. */
export type ClientKind = Exclude<ToServer['type'], 'hello'>;

/** One message and whoever sent it. The data is raw: a handler parses it before anything else. */
export interface Incoming {
  data: unknown;
  kind: ClientKind;
  socket: WebSocket;
  who: Connected;
  /** The sender as the log writes them down. */
  authorOf: () => Author;
}

export type Handler = (message: Incoming) => void;
export type Handlers = Record<ClientKind, Handler>;

type Screen = { socket: WebSocket; role: string; character?: string };

/**
 * The running game, as the handlers see it. `start()` builds it once; everything here is
 * the same object every screen is served from, so a handler that changes it changes it for
 * the whole table. The last four can be replaced while the server runs — read them from
 * here each time (`game.weather`), never take them out into a constant.
 */
export interface Game {
  readonly log: Log;
  readonly state: State;
  readonly compendium: Compendium;
  readonly demo: boolean;

  // Who is here, and how they are told
  readonly connected: Map<string, Connected>;
  readonly send: (socket: WebSocket, message: FromServer) => void;
  readonly broadcastAll: (message: FromServer) => void;
  /** Sends out an event already applied, with everything that follows from it. */
  readonly publish: (event: GameEvent) => void;

  // Characters: the engine's numbers and the files behind them
  readonly sheets: Record<string, SheetSummary>;
  readonly companions: Record<string, CompanionSummary>;
  readonly restPlans: Record<string, Record<RestKind, RestPlan>>;
  readonly effectsOf: (slug: string) => HolotableEffect[];
  readonly ownerOf: (slug: string) => string | undefined;
  readonly partyNames: () => Record<string, string>;
  readonly rawOf: (slug: string) => RawCharacter | null;
  readonly rawLines: RawEvent[];
  readonly characterFileChanged: (slug: string) => void;
  readonly fileWritten: (line: RawEvent) => void;

  // The fight
  readonly combat: CombatTracker;
  readonly broadcastCombat: () => void;
  /** The sheets, and the fight when they moved somebody in it (F-209). */
  readonly broadcastSheets: () => void;
  readonly nextTurnOf: (slug: string) => { round: number; of: string } | undefined;
  readonly table: TableSettings;
  readonly enemyProfiles: (partyArmorClass: number) => EnemyProfile[];
  readonly kit: () => PartyKit;

  // Ships and their crew
  readonly ships: ShipStates;
  readonly crew: CrewStations;
  readonly shipSummary: (slug: string) => ShipSummary | undefined;
  readonly shipSummaries: () => Record<string, ShipSummary>;
  readonly shipsMessage: () => FromServer;
  readonly broadcastRoleCards: () => void;

  // The scene, the letters, the talk
  readonly npcs: SceneNpcs;
  readonly broadcastNpcs: () => void;
  readonly weatherChanged: () => void;
  readonly handouts: HandoutLine[];
  readonly sendHandouts: (to: Screen) => void;
  readonly chat: ChatLine[];
  readonly sendChat: (to: Screen) => void;

  // Levels and questions
  readonly levelCall: LevelCall;
  readonly broadcastLevelCall: (ended?: LevelCallEnded) => void;
  readonly describeDraft: (slug: string, choice: LevelUpChoice) => string;
  readonly questions: Questions;
  readonly broadcastQuestions: () => void;

  // Homebrew and the glossary
  readonly homebrewItems: Record<string, HomebrewItem[]>;
  readonly homebrewFileMessage: () => FromServer;
  readonly readHomebrew: () => Homebrew;
  readonly matchHomebrew: () => void;
  readonly refreshParts: () => void;
  readonly glossary: Glossary;
  readonly catalog: ReturnType<typeof buildTermCatalog>;

  // Where things are written
  readonly repoDir: string;
  readonly stateDir: string;
  readonly tableDir: string;
  readonly homebrewDir: string;
  readonly charactersDir: string;
  readonly companionsDir: string;
  readonly deploymentsDir: string;
  readonly shipsDir: string;
  /** The folder for the evening's one file (F-180). */
  readonly bundleDir: () => string;

  weather: SceneWeather | null;
  homebrew: Homebrew;
  termIndex: ReturnType<typeof buildTermIndex>;
  /** A session is being closed right now: a second click must not close the next one. */
  closing: boolean;
}
