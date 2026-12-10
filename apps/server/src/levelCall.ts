// A level called at the table (F-137).
//
// The GM says "level" — to one or to all — and each called phone shows the level-up
// screen (F-136's form). A player's choice is a draft: sent again, it replaces the last
// one; nothing is written into the sheet until the GM confirms. Then every complete draft
// goes into its character's file the F-135 way — one log line per character, because
// each file keeps its own chain of hashes and its own undo — and whoever is still
// thinking stays called.
//
// The call and the drafts are log lines (ADR 0002): the laptop can restart in the middle
// and the table picks up where it was.
import { randomUUID } from 'node:crypto';
import type { Author, LevelCallEntry, LevelLine, LevelUpChoice, RawEvent } from '@holotable/protocol';
import type { Log } from './log.js';

type CallLine = Extract<LevelLine, { type: 'level.call' }>;

export class LevelCall {
  private call: CallLine | null = null;
  private drafts = new Map<string, LevelUpChoice>();

  constructor(private readonly log: Log, lines: LevelLine[]) {
    for (const line of lines) this.replay(line);
  }

  private replay(line: LevelLine): void {
    if (line.type === 'level.call') {
      this.call = line;
      this.drafts.clear();
    } else if (line.type === 'level.draft') {
      if (this.call !== null && this.call.characters.includes(line.character)) this.drafts.set(line.character, line.choice);
    } else {
      this.call = null;
      this.drafts.clear();
    }
  }

  private append(line: LevelLine): void {
    this.log.append(line);
    this.replay(line);
  }

  get open(): boolean {
    return this.call !== null;
  }

  called(character: string): boolean {
    return this.call?.characters.includes(character) === true;
  }

  draftOf(character: string): LevelUpChoice | undefined {
    return this.drafts.get(character);
  }

  /** Characters whose level from this call is already in their sheet. */
  done(raws: RawEvent[]): Set<string> {
    const since = this.call?.at ?? Infinity;
    const undone = new Set(raws.flatMap((r) => (r.undoes === undefined ? [] : [r.undoes])));
    return new Set(raws
      .filter((r) => r.at >= since && r.undoes === undefined && !undone.has(r.id) && r.text.startsWith('рівень '))
      .map((r) => r.character));
  }

  start(author: Author, characters: string[]): string | null {
    if (this.call !== null) return 'рівень уже оголошено — спершу підтверди або скасуй його';
    this.append({ id: randomUUID(), at: Date.now(), author, type: 'level.call', characters });
    return null;
  }

  draft(author: Author, character: string, choice: LevelUpChoice): string | null {
    if (this.call === null) return 'рівня зараз не оголошено';
    if (!this.called(character)) return 'тобі рівень не оголошено';
    this.append({ id: randomUUID(), at: Date.now(), author, type: 'level.draft', character, choice });
    return null;
  }

  end(author: Author, reason: 'confirmed' | 'cancelled'): void {
    if (this.call === null) return;
    this.append({ id: randomUUID(), at: Date.now(), author, type: 'level.end', reason });
  }

  /** Who is where, in the order the GM called them; `describe` says what a draft chose. */
  entries(raws: RawEvent[], describe: (character: string, choice: LevelUpChoice) => string): LevelCallEntry[] {
    if (this.call === null) return [];
    const done = this.done(raws);
    return this.call.characters.map((character) => {
      const choice = this.drafts.get(character);
      if (done.has(character)) return { character, status: 'done' as const };
      if (choice === undefined) return { character, status: 'thinking' as const };
      return { character, status: 'chosen' as const, text: describe(character, choice) };
    });
  }

  get at(): number {
    return this.call?.at ?? 0;
  }
}
