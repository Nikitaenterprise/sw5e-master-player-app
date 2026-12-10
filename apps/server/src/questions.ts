// "Ask the player" (F-138): one owed choice of a past level, sent to one phone.
//
// The GM presses "ask" by a gap on the card; the player's phone shows only that one
// question with its options; the answer is written into the sheet the F-135 way, by the
// player, because the GM asked. The question is a log line (ADR 0002), so a restart does
// not lose it; one the sheet no longer owes (the GM chose it himself meanwhile) is simply
// not shown, and an answer to it is refused by the write's own check.
import { randomUUID } from 'node:crypto';
import type { Author, Question, QuestionLine } from '@holotable/protocol';
import type { Log } from './log.js';

export class Questions {
  private open = new Map<string, Question>();

  constructor(private readonly log: Log, lines: QuestionLine[]) {
    for (const line of lines) this.replay(line);
  }

  private replay(line: QuestionLine): void {
    if (line.type === 'question.ask') this.open.set(line.question.id, line.question);
    else this.open.delete(line.question);
  }

  private append(line: QuestionLine): void {
    this.log.append(line);
    this.replay(line);
  }

  get(id: string): Question | undefined {
    return this.open.get(id);
  }

  /** Already asked and not answered: the same gap of the same character. */
  asked(character: string, text: string): boolean {
    return [...this.open.values()].some((q) => q.character === character && q.text === text);
  }

  ask(author: Author, question: Omit<Question, 'id'>): Question {
    const full: Question = { id: randomUUID(), ...question };
    this.append({ id: randomUUID(), at: Date.now(), author, type: 'question.ask', question: full });
    return full;
  }

  end(author: Author, id: string, reason: 'answered' | 'cancelled'): void {
    if (!this.open.has(id)) return;
    this.append({ id: randomUUID(), at: Date.now(), author, type: 'question.end', question: id, reason });
  }

  /** The open questions the sheets still owe; `owes` says whether a gap is still there. */
  list(owes: (character: string, text: string) => boolean): Question[] {
    return [...this.open.values()].filter((q) => owes(q.character, q.text));
  }
}
