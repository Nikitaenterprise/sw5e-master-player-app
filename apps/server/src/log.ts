// Event log (ADR 0002). A file that is only ever appended to.
//
// Why append + fsync rather than a database: the owner has 3-4 hours of power
// a day at home, and the laptop can die mid-session. Appending one line with
// fsync is atomic: at most one event is lost, never the session. No database
// gives that simple a guarantee for the same price.
import { appendFileSync, openSync, fstatSync, fsyncSync, closeSync, readFileSync, readSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isChatLine, isCombatEvent, isHandout, isNpcEvent, isLevelLine, isQuestionLine, isRawEvent, isSceneEvent, isShipCrewEvent, isShipEvent, type ChatLine, type CombatEvent, type GameEvent, type HandoutLine, type LogLine, type NpcEvent, type LevelLine, type QuestionLine, type RawEvent, type SceneEvent, type ShipCrewEvent, type ShipEvent } from '@holotable/protocol';

/**
 * What a log file holds. State changes and combat lines live in the same file, in the
 * order they happened, and are handed out apart because they are replayed by different
 * owners: the character state and the fight (F-054). A line of a kind this version does
 * not know is simply not handed to anyone, so an older build can read a newer log.
 */
export interface LogContents {
  events: GameEvent[];
  combat: CombatEvent[];
  /** Handouts the GM gave (F-071). */
  handouts: HandoutLine[];
  /** The scene's NPCs (F-085). */
  npcs: NpcEvent[];
  /** The scene itself: the weather (F-086). */
  scene: SceneEvent[];
  /** Changes to ships (F-060). */
  ships: ShipEvent[];
  /** Who sat down at which station (F-061). */
  crew: ShipCrewEvent[];
  /** Choices written into the characters' own files (F-135). */
  raws: RawEvent[];
  /** Messages at the table (F-187): the whole table's, filtered per screen on the way out. */
  chat: ChatLine[];
  /** A level called at the table (F-137). */
  levels: LevelLine[];
  /** Questions sent to one phone (F-138). */
  questions: QuestionLine[];
  corruptLines: number;
}

/** Whether the file stops without a line end — what a power cut in mid-write leaves. */
function endsMidLine(file: string): boolean {
  if (!existsSync(file)) return false;
  const fd = openSync(file, 'r');
  try {
    const { size } = fstatSync(fd);
    if (size === 0) return false;
    const last = Buffer.alloc(1);
    readSync(fd, last, 0, 1, size - 1);
    return last[0] !== 0x0a;
  } finally {
    closeSync(fd);
  }
}

export class Log {
  private currentFile: string;
  private currentNumber: number;
  /** The file whose end is known to be whole: only a line from before this start can be torn. */
  private checked: string | null = null;

  constructor(
    readonly dir: string,
    sessionNumber?: number,
  ) {
    mkdirSync(dir, { recursive: true });
    this.currentNumber = sessionNumber ?? Log.last(dir);
    this.currentFile = Log.fileFor(dir, this.currentNumber);
  }

  get file(): string {
    return this.currentFile;
  }

  get sessionNumber(): number {
    return this.currentNumber;
  }

  static fileFor(dir: string, n: number): string {
    return join(dir, `session-${String(n).padStart(2, '0')}.jsonl`);
  }

  /** Numbers of all session logs in the folder, ascending. */
  static numbers(dir: string): number[] {
    if (!existsSync(dir)) return [];
    return readdirSync(dir)
      .map((name) => /^session-(\d+)\.jsonl$/.exec(name)?.[1])
      .filter((n): n is string => n !== undefined)
      .map(Number)
      .sort((a, b) => a - b);
  }

  /**
   * Closes the current session and opens the next one (F-024). The new file is created
   * empty right away: otherwise a restart before the first event would find the closed
   * session as the latest and keep writing into it.
   */
  next(): number {
    this.currentNumber += 1;
    this.currentFile = Log.fileFor(this.dir, this.currentNumber);
    if (!existsSync(this.currentFile)) writeFileSync(this.currentFile, '', 'utf8');
    return this.currentNumber;
  }

  /** Number of the latest session in the folder, or 1 when there are no logs yet. */
  static last(dir: string): number {
    const numbers = Log.numbers(dir);
    return numbers.length === 0 ? 1 : Math.max(...numbers);
  }

  /**
   * Appends an event and waits until it is physically on disk.
   * Synchronous, with fsync, on purpose: a few events per second at the table, so the
   * cost is nil and the guarantee is worth it.
   */
  append(line: LogLine): void {
    // The power may have gone out in the middle of a line. Writing straight after it would
    // glue this line to the torn one and lose both (F-207), so the torn one is closed first.
    const closing = this.checked !== this.file && endsMidLine(this.file) ? '\n' : '';
    // Not known whole until this line is in: a full disk tears a line as well.
    this.checked = null;
    appendFileSync(this.file, `${closing}${JSON.stringify(line)}\n`, 'utf8');
    this.checked = this.file;
    const fd = openSync(this.file, 'r+');
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  }

  /**
   * Reads the log. A corrupt last line (cut off by a power outage) is skipped — that
   * is exactly the "at most one lost event" promised above.
   */
  read(): LogContents {
    return Log.readFile(this.file);
  }

  /**
   * Reads every session up to and including the current one, in order. The state of
   * the party is the sum of all sessions played, not of the last one: closing a
   * session must not hand everyone their hit points back.
   */
  readAll(): LogContents {
    const events: GameEvent[] = [];
    const combat: CombatEvent[] = [];
    const handouts: HandoutLine[] = [];
    const npcs: NpcEvent[] = [];
    const scene: SceneEvent[] = [];
    const ships: ShipEvent[] = [];
    const crew: ShipCrewEvent[] = [];
    const raws: RawEvent[] = [];
    const levels: LevelLine[] = [];
    const questions: QuestionLine[] = [];
    const chat: ChatLine[] = [];
    let corruptLines = 0;
    for (const n of Log.numbers(this.dir).filter((k) => k <= this.currentNumber)) {
      const part = Log.readFile(Log.fileFor(this.dir, n));
      events.push(...part.events);
      combat.push(...part.combat);
      // Which evening a handout belongs to is the file it lies in (F-170), so it is
      // stamped on the way out instead of being written into the line.
      handouts.push(...part.handouts.map((h) => (h.type === 'handout.sent' ? { ...h, session: n } : h)));
      npcs.push(...part.npcs);
      scene.push(...part.scene);
      ships.push(...part.ships);
      crew.push(...part.crew);
      raws.push(...part.raws);
      levels.push(...part.levels);
      questions.push(...part.questions);
      chat.push(...part.chat);
      corruptLines += part.corruptLines;
    }
    return { events, combat, handouts, npcs, scene, ships, crew, raws, levels, questions, chat, corruptLines };
  }

  private static readFile(file: string): LogContents {
    if (!existsSync(file)) return { events: [], combat: [], handouts: [], npcs: [], scene: [], ships: [], crew: [], raws: [], levels: [], questions: [], chat: [], corruptLines: 0 };
    const lines = readFileSync(file, 'utf8').split('\n').filter((r) => r.trim() !== '');
    const events: GameEvent[] = [];
    const combat: CombatEvent[] = [];
    const handouts: HandoutLine[] = [];
    const npcs: NpcEvent[] = [];
    const scene: SceneEvent[] = [];
    const ships: ShipEvent[] = [];
    const crew: ShipCrewEvent[] = [];
    const raws: RawEvent[] = [];
    const levels: LevelLine[] = [];
    const questions: QuestionLine[] = [];
    const chat: ChatLine[] = [];
    let corrupt = 0;
    for (const line of lines) {
      let parsed: LogLine;
      try {
        parsed = JSON.parse(line) as LogLine;
      } catch {
        corrupt += 1;
        continue;
      }
      // A line that is valid JSON but says nothing about what it is counts as damaged:
      // guessing what it meant is how a log stops being a source of truth.
      if (typeof (parsed as { type?: unknown }).type !== 'string') {
        corrupt += 1;
        continue;
      }
      if (isChatLine(parsed)) chat.push(parsed);
      else if (isCombatEvent(parsed)) combat.push(parsed);
      else if (isHandout(parsed)) handouts.push(parsed);
      else if (isNpcEvent(parsed)) npcs.push(parsed);
      else if (isSceneEvent(parsed)) scene.push(parsed);
      else if (isShipEvent(parsed)) ships.push(parsed);
      else if (isShipCrewEvent(parsed)) crew.push(parsed);
      else if (isRawEvent(parsed)) raws.push(parsed);
      else if (isLevelLine(parsed)) levels.push(parsed);
      else if (isQuestionLine(parsed)) questions.push(parsed);
      else if (parsed.type === 'state.changed') events.push(parsed);
    }
    return { events, combat, handouts, npcs, scene, ships, crew, raws, levels, questions, chat, corruptLines: corrupt };
  }
}
