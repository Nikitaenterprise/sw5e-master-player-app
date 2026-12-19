// Link to the server: socket, reconnection, and all the state that arrives.
//
// The client never considers itself the source of truth (ADR 0002). It sends
// intents and listens for events. If the socket drops it reconnects on its own,
// because nobody at the table should reload a phone page over a two-second wifi dip.
import { rebase, type CharacterProfile, type ChatMessage, type EncounterProposal, type EnemyShipSize, type ShipDamageOptions, type ShipState, type ShipSummary, type Handout, type HolotableEffect, type HomebrewDef, type HomebrewItem, type SceneNote, type RawChoice, type RawNote, type LevelCallEnded, type LevelCallMessage, type LevelUpChoice, type Question, type NpcRecord, type SceneUndo, type SceneNpc, type WeatherNow, type WeatherWhy, type RoleCard, type ShipActionCard, type CompanionSummary, type FightSummary, type CharacterState, type Client, type CombatState, type WhoCounts, type FromServer, type RestedMessage, type GameEvent, type GlossaryRow, type Intent, type Role, type SessionClosed, type SheetSummary, type StateField, type StoryStatblock, type ToServer } from '@holotable/protocol';

export type Connection =
  | { status: 'connecting' }
  | { status: 'online' }
  | { status: 'dropped'; afterMs: number }
  /** The demo cut this screen's wifi on purpose (F-045); no reconnect until it is back. */
  | { status: 'cut' }
  | { status: 'error'; text: string };

export interface Snapshot {
  connection: Connection;
  me: string;
  clients: Client[];
  characters: Record<string, CharacterState>;
  /** Computed sheets, sent by the server on connect. Never stored (ADR 0003). */
  sheets: Record<string, SheetSummary>;
  /** Latest events, newest first. The basis of the GM's notification feed (F-022). */
  events: GameEvent[];
  /** The server's last refusal — so the player can see why it did not work. */
  refusal: string | null;
  /** Number of the session being played. 0 until the server has said. */
  session: number;
  /** The last session closing, with whether git saved it (F-024). */
  lastClosed: SessionClosed | null;
  /** The four-screen demo: changes go to a throwaway log (F-037). */
  demo: boolean;
  /** Changes pressed but not yet confirmed by the server (F-045). */
  pending: number;
  /** Those changes themselves, oldest first, so the screen can show them at once (F-046). */
  queued: Intent[];
  /** The owner's glossary of game terms (F-025). Empty until the server sends it. */
  glossary: Record<string, string>;
  /** Every term worth translating, for the GM's glossary editor (F-033). */
  glossaryIndex: GlossaryRow[];
  /** A few lines from the book per term, for hover hints (F-051). */
  briefs: Record<string, string>;
  /** What each exhaustion level does, from the book's table (F-056). */
  exhaustionLevels: string[];
  /** The book's conditions, for the phone's picker (F-175). */
  conditionNames: string[];
  /** Who the character is — biography, looks, traits (F-177). */
  profiles: Record<string, CharacterProfile>;
  /** Messages this screen may read, oldest first (F-187). */
  chat: ChatMessage[];
  /** Fights of this session that have ended, oldest first (F-059). */
  fights: FightSummary[];
  /** Companions and their state — hit points, conditions (F-039). */
  companions: Record<string, CompanionSummary>;
  companionStates: Record<string, CharacterState>;
  /** The book's sentences on fighting with a companion, verbatim. */
  companionRules: string[];
  /** The last compendium-wide glossary search and what it found (F-052). */
  glossaryFound: { q: string; rows: GlossaryRow[] };
  /** The last proposal of the fight generator (F-079). Null until the GM asks. */
  encounter: EncounterProposal | null;
  /** The fight: order, whose turn, which round. Null when there is none (F-054). */
  combat: CombatState | null;
  /** Who adds the modifiers, per character (F-064). Missing means the default. */
  counts: Record<string, WhoCounts>;
  /** Each character's homebrew items with effects, from the owner's file (F-066). */
  homebrew: Record<string, HomebrewItem[]>;
  /** What is wrong with the homebrew file, if anything — shown to the GM. */
  homebrewProblems: string[];
  /** The whole homebrew file, for the GM's editor (F-068). */
  homebrewFile: Record<string, HomebrewDef>;
  /** Custom equipment in the sheets the file does not know yet. */
  homebrewCandidates: string[];
  /** Handouts this screen may read, oldest first (F-071). */
  handouts: Handout[];
  /** The last rest and what it gave each character, in words (F-113). */
  lastRest: RestedMessage | null;
  /** Ships: numbers and state, for every screen (F-060). */
  ships: Record<string, { summary: ShipSummary; state: ShipState }>;
  /** What each level of system damage does, from the book (F-063). */
  systemDamageLevels: string[];
  /** NPCs of the scene this screen may see (F-085). A player gets only shown names. */
  npcs: SceneNpc[];
  /** The scene's trace for the GM's feed — NPCs and weather — oldest first (F-085, F-086). */
  sceneNotes: SceneNote[];
  /** Choices written into the characters' files, oldest first (F-135). The GM's alone. */
  rawNotes: RawNote[];
  /** A level called at the table (F-137): the GM sees everyone, a phone sees itself. */
  levelCall: LevelCallMessage['call'];
  /** How the last call ended (F-213), kept until the next one: the phone says it until it is read. */
  levelEnded: LevelCallEnded | null;
  /** Questions about past levels' choices (F-138): the GM's all, a phone its own. */
  questions: Question[];
  /** What broke in the last hot update (F-141) — the GM's red line; null — nothing. */
  hotProblem: string | null;
  /** Characters' files the server could not read (F-194); only the GM is told. */
  sheetProblems: string[];
  /** The scene's weather: what is on, what can be turned on (F-086). */
  weather: WeatherNow | null;
  /** This player's own station card, when the GM has seated them (F-061). */
  roleCard: RoleCard | null;
  /** The ship whose station this player mans. */
  roleShip: string | null;
  /** The actions of starship combat, for the card (F-032). */
  roleActions: ShipActionCard[];
}

export const EMPTY: Snapshot = {
  connection: { status: 'connecting' },
  me: '',
  clients: [],
  characters: {},
  sheets: {},
  events: [],
  refusal: null,
  session: 0,
  lastClosed: null,
  demo: false,
  pending: 0,
  queued: [],
  glossary: {},
  glossaryIndex: [],
  briefs: {},
  exhaustionLevels: [],
  conditionNames: [],
  profiles: {},
  chat: [],
  fights: [],
  companions: {},
  companionStates: {},
  companionRules: [],
  homebrew: {},
  homebrewProblems: [],
  homebrewFile: {},
  homebrewCandidates: [],
  handouts: [],
  lastRest: null,
  ships: {},
  systemDamageLevels: [],
  npcs: [],
  sceneNotes: [],
  rawNotes: [],
  levelCall: null,
  levelEnded: null,
  questions: [],
  hotProblem: null,
  sheetProblems: [],
  weather: null,
  roleCard: null,
  roleShip: null,
  roleActions: [],
  glossaryFound: { q: '', rows: [] },
  encounter: null,
  combat: null,
  counts: {},
};

/**
 * A character as this screen should show it (F-046): what the server confirmed, plus
 * every change pressed here and not yet confirmed, each applied as the difference it
 * is. With no connection the player still sees their −5 HP at once.
 */
export function withQueued(server: CharacterState | undefined, queued: Intent[], character: string): CharacterState | undefined {
  if (server === undefined) return undefined;
  let shown: CharacterState = { ...server };
  for (const intent of queued) {
    if (intent.character !== character) continue;
    shown = { ...shown, ...rebase(shown, intent.base ?? {}, intent.changes) };
  }
  return shown;
}

/** Fields of this character with a change still waiting for the server. */
export function queuedFields(queued: Intent[], character: string): Set<StateField> {
  const fields = new Set<StateField>();
  for (const intent of queued) {
    if (intent.character !== character) continue;
    for (const field of Object.keys(intent.changes) as StateField[]) fields.add(field);
  }
  return fields;
}

/**
 * An intent id. Not crypto.randomUUID: a phone opening http://192.168.x.x is not a
 * secure context, and there that function does not exist.
 */
let counter = 0;
export function intentId(): string {
  counter += 1;
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${counter.toString(36)}`;
}

/** What the person was looking at, for exactly the fields they are changing. */
export function baseFor(seen: CharacterState | undefined, changes: CharacterState): CharacterState {
  const base: CharacterState = {};
  if (seen === undefined) return base;
  for (const field of Object.keys(changes) as StateField[]) {
    const value = seen[field];
    if (value !== undefined) base[field] = value;
  }
  return base;
}

/** Reads role and character from the URL: ?as=gm or ?as=player&character=krinzh-dor */
export function roleFromUrl(search: string): { role: Role; character?: string } {
  const p = new URLSearchParams(search);
  const role: Role = p.get('as') === 'gm' ? 'gm' : 'player';
  const character = p.get('character');
  return character === null || character === '' ? { role } : { role, character };
}

/** Pause before the next attempt: grows, but never beyond 5 seconds. */
export function backoff(attempt: number): number {
  return Math.min(5000, 300 * 2 ** Math.max(0, attempt - 1));
}

export interface Controls {
  /**
   * Send an intent to change state. The server decides whether it is allowed. `base` is
   * what the change is relative to; by default, what this screen shows right now.
   */
  sendChange: (character: string, changes: CharacterState, note?: string, base?: CharacterState) => void;
  /** Announce a rest for the whole party. The server refuses it from a player. */
  sendRest: (kind: 'short' | 'long') => void;
  /** Close the session: commit state/ to git and open the next one. GM only. */
  closeSession: () => void;
  /** Set one glossary word; an empty word removes it. GM only (F-033). */
  setTerm: (key: string, value: string) => void;
  /** Look for terms anywhere in the compendium, to translate them. GM only (F-052). */
  searchTerms: (q: string) => void;
  /** Start the fight: the party goes into the turn order. GM only (F-054). */
  /** Ground fight, or a fight between ships (F-123). */
  startCombat: (space?: boolean) => void;
  /**
   * Send what came up on a d20, and the sum the person worked out when they are the one
   * counting (ADR 0007). A player may send only their own character's roll.
   */
  rollInitiative: (character: string, roll: number, said?: number) => void;
  /** Switch who counts for one character: the person or the app. GM only (F-064). */
  setCounts: (character: string, who: WhoCounts) => void;
  /** Move the turn on, or back when a button was pressed too early. GM only. */
  advanceTurn: (direction: 'next' | 'back') => void;
  /** End the fight. The order goes away, nobody's numbers change. GM only. */
  /** End the fight, taking off the conditions the GM ticked (F-059). */
  endCombat: (clear?: { character: string; condition: string }[]) => void;
  /**
   * Bring creatures into the fight; hp only when the GM rolled it (F-055). With `own` the
   * creature is the owner's, out of a story block (F-188), and his numbers are used.
   */
  addEnemies: (monster: string, count: number, hp?: number, own?: StoryStatblock) => void;
  /** Ask the server for enemies that fit a fight of this difficulty (F-079). */
  /** Throw a thing at the enemy: the sum the player rolled goes to the GM (F-149). */
  throwItem: (character: string, item: string, total: number) => void;
  /** The GM is done with the throw on the table (F-149). */
  throwDone: () => void;
  generateEncounter: (difficulty: string, options?: { seed?: number; theme?: string; goal?: string; challenge?: boolean; space?: boolean }) => void;
  /** Enemy ships into a space fight, generated by the book (F-124). */
  addEnemyShips: (size: EnemyShipSize, tier: number, count: number, name?: string) => void;
  /** Damage (positive) or heal (negative) one enemy. */
  damageEnemy: (enemy: string, amount: number) => void;
  /** An enemy leaves the fight. */
  removeEnemy: (enemy: string) => void;
  /** The conditions on one enemy, the whole list (F-056). */
  setEnemyConditions: (enemy: string, conditions: string[]) => void;
  /** The effects on one enemy, the whole list (F-084). */
  setEnemyEffects: (enemy: string, effects: HolotableEffect[]) => void;
  /**
   * Add an NPC to the scene or change him (F-085). `base` is what this screen was
   * looking at: with it the server applies only what changed here (F-090).
   */
  setNpc: (npc: NpcRecord, base?: NpcRecord) => void;
  /** Take back one line of the scene's trace: an NPC (F-090) or the weather (F-086). */
  undoScene: (undo: SceneUndo) => void;
  /** Turn a weather on, or off with null (F-086). */
  setWeather: (weather: string | null) => void;
  /** This NPC leaves the scene. */
  removeNpc: (npc: string) => void;
  /** Use one of my things on this NPC (F-106). */
  npcUse: (npc: string, character: string, item: string) => void;
  /** GM: take back a thing used on an NPC; it returns to its owner (F-106). */
  npcUseUndo: (npc: string, modifier: string) => void;
  /** The scene is over: everyone out. */
  clearNpcs: () => void;
  /** An attack roll from the "your turn" screen (F-057). */
  attackRoll: (character: string, weapon: string, roll: number, said?: number) => void;
  /** "Turn over" from the phone (F-057). */
  turnDone: () => void;
  /** Write down what happened on a turn that left no trace (F-183). GM only. */
  noteTurn: (turn: string, round: number, what: string) => void;
  /** A death saving throw (F-058). */
  deathSave: (character: string, roll: number, said?: number) => void;
  /** Use a homebrew item; `spend: false` — the GM puts its effects on without using one up (F-067). */
  useItem: (character: string, item: string, spend: boolean) => void;
  /** Throw away one of a thing (F-160): the player his own, the GM anyone's. */
  dropItem: (character: string, item: string) => void;
  /** Send a handout to some players, or to all with an empty list. GM only (F-071). */
  sendHandout: (title: string, text: string, to: string[], extra?: { mono?: boolean; picture?: string }) => void;
  /** Write a message to these people — the conversation IS its members (F-187). */
  sendChat: (members: string[], text: string) => void;
  /** Take a handout back from these players, or from everyone (F-105). */
  withdrawHandout: (handout: string, from: string[]) => void;
  /** Damage to a ship — shields first; or a change to its state. GM only (F-060). */
  shipDamage: (ship: string, amount: number, options?: ShipDamageOptions) => void;
  shipSet: (ship: string, changes: ShipState) => void;
  /** A die rolled at the table for the weather's timer. GM only (F-072). */
  rollWeather: (why: WeatherWhy, value: number) => void;
  /** Seat someone at a station, or free it with null. GM only (F-061). */
  crewSet: (ship: string, deployment: string, character: string | null) => void;
  /** Space combat (F-063): the ship's turn starts; a destruction save; a power die moved. */
  shipTurn: (ship: string, regenerate: boolean, recovered?: number) => void;
  shipDestructionSave: (ship: string, roll: number) => void;
  shipPower: (ship: string, from: string, to: string) => void;
  /** A feature's effect on its owner and the allies picked. GM only (F-069). */
  useFeature: (character: string, feature: string, allies: string[]) => void;
  /** Write a choice into the character's own file (F-135). */
  writeChoice: (character: string, choice: RawChoice) => void;
  /** Take a written choice back. */
  undoRaw: (event: string) => void;
  /** Level at the table (F-137): the GM calls and confirms, a phone sends its choice. */
  callLevel: (characters: string[]) => void;
  sendLevelDraft: (choice: LevelUpChoice) => void;
  confirmLevel: () => void;
  cancelLevel: () => void;
  /** Ask a player one owed choice; a phone answers it (F-138). */
  ask: (character: string, gap: string) => void;
  answer: (question: string, ability: string) => void;
  /** Write one item into the homebrew file, or delete it with null. GM only (F-068). */
  setHomebrewItem: (name: string, def: HomebrewDef | null) => void;
  /**
   * Cut or restore the connection on purpose, as a wifi drop would (the four-screen
   * demo's button). The page stays, and so does its queue of unsent changes.
   */
  setCut: (cut: boolean) => void;
  disconnect: () => void;
}

export function connect(
  role: Role,
  character: string | undefined,
  onChange: (snapshot: Snapshot) => void,
): Controls {
  let snapshot: Snapshot = { ...EMPTY };
  let socket: WebSocket | null = null;
  let timer: number | undefined;
  let closed = false;
  let attempt = 0;
  // Sent only once the server has greeted us and sent the state; until then they wait.
  let ready = false;
  let cut = false;
  // Pressed but not confirmed. Resent on every reconnect until the server acks them —
  // the server applies each id once, so resending never doubles a change (F-045).
  let pending: Intent[] = [];

  const flush = (): void => {
    if (!ready || socket?.readyState !== 1) return;
    for (const intent of pending) socket.send(JSON.stringify(intent));
  };

  const update = (part: Partial<Snapshot>): void => {
    snapshot = { ...snapshot, ...part };
    onChange(snapshot);
  };

  const open = (): void => {
    if (closed || cut) return;
    update({ connection: { status: 'connecting' } });

    const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
    socket = new WebSocket(`${scheme}//${location.host}`);

    socket.addEventListener('open', () => {
      attempt = 0;
      const hello: ToServer = {
        type: 'hello',
        role,
        ...(character === undefined ? {} : { character }),
      };
      socket?.send(JSON.stringify(hello));
    });

    socket.addEventListener('message', (ev) => {
      let m: FromServer;
      try {
        m = JSON.parse(String(ev.data)) as FromServer;
      } catch {
        return;
      }
      switch (m.type) {
        case 'welcome':
          update({
            connection: { status: 'online' },
            me: m.me,
            clients: m.clients,
            session: typeof m.session === 'number' ? m.session : 0,
            demo: m.demo === true,
          });
          break;
        case 'clients':
          update({ clients: m.clients });
          break;
        case 'state':
          update({ characters: m.characters, companionStates: m.companions ?? {} });
          ready = true;
          flush();
          break;
        case 'ack':
          pending = pending.filter((i) => i.id !== m.intent);
          update({ pending: pending.length, queued: pending });
          break;
        case 'sheets':
          update({ sheets: m.sheets });
          break;
        case 'history':
          // Replaces, never appends: after a reconnect the server's log is the truth,
          // and appending would show every line twice.
          update({ events: [...m.events].reverse().slice(0, 100), fights: m.fights ?? [] });
          break;
        case 'glossary':
          update({ glossary: m.terms });
          break;
        case 'companions':
          update({ companions: m.companions, companionRules: m.rules });
          break;
        case 'homebrew':
          update({ homebrew: m.items, homebrewProblems: m.problems });
          break;
        case 'role-card':
          update({ roleCard: m.card, roleShip: m.ship, roleActions: m.actions });
          break;
        case 'ships':
          update({ ships: m.ships, systemDamageLevels: m.systemDamageLevels ?? [] });
          break;
        case 'handouts':
          update({ handouts: m.handouts });
          break;
        case 'rested':
          update({ lastRest: m });
          break;
        case 'npcs':
          update({ npcs: m.npcs });
          break;
        case 'raw-notes':
          update({ rawNotes: m.notes });
          break;
        case 'level-call':
          // A new call makes the old ending old news; a reconnect (no `ended`) keeps it.
          update({ levelCall: m.call, ...(m.ended !== undefined ? { levelEnded: m.ended } : m.call !== null ? { levelEnded: null } : {}) });
          break;
        case 'questions':
          update({ questions: m.questions });
          break;
        case 'sheet-problems':
          update({ sheetProblems: m.problems });
          break;
        case 'hot':
          update({ hotProblem: m.problem });
          // A new build is in: the page reloads itself. The character is in the address
          // and the device's memory, and the state comes from the server again.
          if (m.reload) setTimeout(() => location.reload(), 300);
          break;
        case 'scene-notes':
          update({ sceneNotes: m.notes });
          break;
        case 'weather':
          update({ weather: m.weather });
          break;
        case 'homebrew-file':
          update({ homebrewFile: m.items, homebrewCandidates: m.candidates });
          break;
        case 'fight-summary':
          update({ fights: [...snapshot.fights, m.summary] });
          break;
        case 'briefs':
          update({ briefs: m.briefs, exhaustionLevels: m.exhaustion ?? [], conditionNames: m.conditions ?? [] });
          break;
        case 'profiles':
          update({ profiles: m.profiles });
          break;
        case 'chat':
          update({ chat: m.messages });
          break;
        case 'glossary-found':
          update({ glossaryFound: { q: m.q, rows: m.rows } });
          break;
        case 'encounter-proposal':
          update({ encounter: m });
          break;
        case 'glossary-index':
          update({ glossaryIndex: m.rows });
          break;
        case 'counts':
          update({ counts: m.counts });
          break;
        case 'combat':
          // Always the whole fight, never a patch: the server is the one that knows the
          // order, and a screen that reconnects mid-fight must not stitch it together.
          update({ combat: m.combat });
          break;
        case 'event':
          // Our own change is now in the server's state: drop it from the queue in the
          // same update, or the screen would count it twice until the ack arrives.
          if (m.event.intent !== undefined) pending = pending.filter((i) => i.id !== m.event.intent);
          update({
            pending: pending.length,
            queued: pending,
            // A companion's change goes to the companions, not into the party (F-039).
            ...(m.event.character in snapshot.companions
              ? { companionStates: { ...snapshot.companionStates, [m.event.character]: m.state } }
              : { characters: { ...snapshot.characters, [m.event.character]: m.state } }),
            events: [m.event, ...snapshot.events].slice(0, 100),
            refusal: null,
          });
          break;
        case 'session-closed':
          // The feed is the session's story; a new session starts with a clean page.
          update({ session: m.opened, lastClosed: m, events: [], fights: [] });
          break;
        case 'refused':
          update({ refusal: m.reason });
          break;
        case 'error':
          update({ connection: { status: 'error', text: m.text } });
          break;
      }
    });

    socket.addEventListener('close', () => {
      ready = false;
      if (closed) return;
      if (cut) {
        update({ connection: { status: 'cut' } });
        return;
      }
      attempt += 1;
      const ms = backoff(attempt);
      update({ connection: { status: 'dropped', afterMs: ms } });
      timer = window.setTimeout(open, ms);
    });
  };

  open();

  return {
    sendChange: (whom, changes, note, base) => {
      // Never dropped on the floor: with no connection the change waits in the queue
      // and goes out on reconnect, applied as a difference onto whatever is true then.
      const intent: Intent = {
        type: 'intent',
        character: whom,
        changes,
        // By default relative to what this screen shows, queued changes included.
        base: base ?? baseFor(withQueued(snapshot.characters[whom] ?? snapshot.companionStates[whom], pending, whom), changes),
        id: intentId(),
        ...(note === undefined ? {} : { note }),
      };
      pending = [...pending, intent];
      update({ pending: pending.length, queued: pending });
      if (ready && socket?.readyState === 1) socket.send(JSON.stringify(intent));
    },
    sendRest: (kind) => {
      if (socket?.readyState !== 1) return;
      const rest: ToServer = { type: 'rest', kind };
      socket.send(JSON.stringify(rest));
    },
    searchTerms: (q) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'glossary-search', q };
      socket.send(JSON.stringify(message));
    },
    // The fight is not queued the way a change is (F-045): a turn order is only
    // meaningful live, and a roll typed with no connection would land in a fight that
    // has since moved on. With no connection these buttons simply do nothing.
    startCombat: (space) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = space === true ? { type: 'combat-start', space: true } : { type: 'combat-start' };
      socket.send(JSON.stringify(message));
    },
    rollInitiative: (whom, roll, said) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = {
        type: 'combat-roll', character: whom, roll,
        ...(said === undefined ? {} : { said }),
      };
      socket.send(JSON.stringify(message));
    },
    setCounts: (whom, who) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'counts-set', character: whom, who };
      socket.send(JSON.stringify(message));
    },
    advanceTurn: (direction) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'combat-turn', direction };
      socket.send(JSON.stringify(message));
    },
    endCombat: (clear) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'combat-end', ...(clear === undefined || clear.length === 0 ? {} : { clear }) };
      socket.send(JSON.stringify(message));
    },
    addEnemies: (monster, count, hp, own) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = {
        type: 'enemies-add', monster, count,
        ...(hp === undefined ? {} : { hp }), ...(own === undefined ? {} : { own }),
      };
      socket.send(JSON.stringify(message));
    },
    throwItem: (character, item, total) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'throw-item', character, item, total };
      socket.send(JSON.stringify(message));
    },
    throwDone: () => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'throw-done' };
      socket.send(JSON.stringify(message));
    },
    generateEncounter: (difficulty, options = {}) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = {
        type: 'generate-encounter',
        difficulty,
        ...(options.seed === undefined ? {} : { seed: options.seed }),
        ...(options.theme === undefined ? {} : { theme: options.theme }),
        ...(options.goal === undefined ? {} : { goal: options.goal }),
        ...(options.challenge === true ? { challenge: true } : {}),
        ...(options.space === true ? { space: true } : {}),
      };
      socket.send(JSON.stringify(message));
    },
    addEnemyShips: (size, tier, count, name) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'enemy-ships-add', size, tier, count, ...(name === undefined || name.trim() === '' ? {} : { name }) };
      socket.send(JSON.stringify(message));
    },
    damageEnemy: (enemy, amount) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'enemy-damage', enemy, amount };
      socket.send(JSON.stringify(message));
    },
    attackRoll: (whom, weapon, roll, said) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'attack-roll', character: whom, weapon, roll, ...(said === undefined ? {} : { said }) };
      socket.send(JSON.stringify(message));
    },
    shipDamage: (ship, amount, options = {}) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = {
        type: 'ship-damage', ship, amount,
        ...(options.type === undefined || options.type === 'energy' ? {} : { damageType: options.type }),
        ...(options.attack === true ? { attack: true } : {}),
        ...(options.critical === true ? { critical: true } : {}),
        ...(options.disable === true ? { disable: true } : {}),
      };
      socket.send(JSON.stringify(message));
    },
    shipTurn: (ship, regenerate, recovered) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'ship-turn', ship, regenerate, ...(recovered === undefined ? {} : { recovered }) };
      socket.send(JSON.stringify(message));
    },
    shipDestructionSave: (ship, roll) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'ship-destruction-save', ship, roll };
      socket.send(JSON.stringify(message));
    },
    shipPower: (ship, from, to) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'ship-power', ship, from, to };
      socket.send(JSON.stringify(message));
    },
    shipSet: (ship, changes) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'ship-set', ship, changes };
      socket.send(JSON.stringify(message));
    },
    rollWeather: (why, value) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'weather-roll', why, value };
      socket.send(JSON.stringify(message));
    },
    crewSet: (ship, deployment, character) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'crew-set', ship, deployment, character };
      socket.send(JSON.stringify(message));
    },
    sendHandout: (title, text, to, extra) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = {
        type: 'handout-send', title, text, to,
        ...(extra?.mono === true ? { mono: true } : {}),
        ...(extra?.picture === undefined ? {} : { picture: extra.picture }),
      };
      socket.send(JSON.stringify(message));
    },
    sendChat: (members, text) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'chat-send', members, text };
      socket.send(JSON.stringify(message));
    },
    withdrawHandout: (handout, from) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'handout-withdraw', handout, from };
      socket.send(JSON.stringify(message));
    },
    writeChoice: (character, choice) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'raw-choice', character, choice };
      socket.send(JSON.stringify(message));
    },
    callLevel: (characters) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'level-call', characters };
      socket.send(JSON.stringify(message));
    },
    sendLevelDraft: (choice) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'level-draft', choice };
      socket.send(JSON.stringify(message));
    },
    confirmLevel: () => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'level-confirm' };
      socket.send(JSON.stringify(message));
    },
    ask: (character, gap) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'ask', character, gap };
      socket.send(JSON.stringify(message));
    },
    answer: (question, ability) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'answer', question, ability };
      socket.send(JSON.stringify(message));
    },
    cancelLevel: () => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'level-cancel' };
      socket.send(JSON.stringify(message));
    },
    undoRaw: (event) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'raw-undo', event };
      socket.send(JSON.stringify(message));
    },
    useFeature: (whom, feature, allies) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'use-feature', character: whom, feature, allies };
      socket.send(JSON.stringify(message));
    },
    setHomebrewItem: (itemName, def) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'homebrew-set', name: itemName, def };
      socket.send(JSON.stringify(message));
    },
    useItem: (whom, item, spend) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'use-item', character: whom, item, spend };
      socket.send(JSON.stringify(message));
    },
    dropItem: (whom, item) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'drop-item', character: whom, item, count: 1 };
      socket.send(JSON.stringify(message));
    },
    deathSave: (whom, roll, said) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'death-save', character: whom, roll, ...(said === undefined ? {} : { said }) };
      socket.send(JSON.stringify(message));
    },
    turnDone: () => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'turn-done' };
      socket.send(JSON.stringify(message));
    },
    noteTurn: (turn, round, what) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'combat-note', turn, round, what };
      socket.send(JSON.stringify(message));
    },
    setEnemyConditions: (enemy, conditions) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'enemy-conditions', enemy, conditions };
      socket.send(JSON.stringify(message));
    },
    setEnemyEffects: (enemy, effects) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'enemy-effects', enemy, effects };
      socket.send(JSON.stringify(message));
    },
    setNpc: (npc, base) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'npc-set', npc, ...(base === undefined ? {} : { base }) };
      socket.send(JSON.stringify(message));
    },
    undoScene: (undo) => {
      if (socket?.readyState !== 1) return;
      // Taking a line back is an ordinary change back to how it was — no new mechanism,
      // exactly as undo works for a character's state (ADR 0002).
      const back: ToServer[] = undo.kind === 'remove'
        ? [{ type: 'npc-remove', npc: undo.npc }]
        : undo.kind === 'set'
          ? [{ type: 'npc-set', npc: undo.npc }]
          : undo.kind === 'weather'
            ? [{ type: 'weather-set', weather: undo.weather }]
            : undo.npcs.map((npc) => ({ type: 'npc-set', npc }));
      for (const message of back) socket.send(JSON.stringify(message));
    },
    npcUse: (npc, character, item) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'npc-use', npc, character, item };
      socket.send(JSON.stringify(message));
    },
    npcUseUndo: (npc, modifier) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'npc-use-undo', npc, modifier };
      socket.send(JSON.stringify(message));
    },
    removeNpc: (npc) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'npc-remove', npc };
      socket.send(JSON.stringify(message));
    },
    clearNpcs: () => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'npcs-clear' };
      socket.send(JSON.stringify(message));
    },
    setWeather: (weather) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'weather-set', weather };
      socket.send(JSON.stringify(message));
    },
    removeEnemy: (enemy) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'enemy-remove', enemy };
      socket.send(JSON.stringify(message));
    },
    setTerm: (key, value) => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'glossary-set', key, value };
      socket.send(JSON.stringify(message));
    },
    closeSession: () => {
      if (socket?.readyState !== 1) return;
      const message: ToServer = { type: 'close-session' };
      socket.send(JSON.stringify(message));
    },
    setCut: (on) => {
      if (on === cut) return;
      cut = on;
      if (timer !== undefined) window.clearTimeout(timer);
      if (on) socket?.close();
      else {
        attempt = 0;
        open();
      }
    },
    disconnect: () => {
      closed = true;
      if (timer !== undefined) window.clearTimeout(timer);
      socket?.close();
    },
  };
}
