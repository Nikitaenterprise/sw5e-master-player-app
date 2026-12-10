// Choices written into a character's own file (F-135).
//
// Leveling up is a choice, and a choice lives in the sw5e.com sheet itself (ADR 0001), not
// in the table's state. So for the first time the app writes into the owner's files —
// and it does so the way the log is written, never in place:
//
//   1. the file as it was is copied next to it (`<slug>.json.bak`);
//   2. a line goes into the log (ADR 0002) with what changed, and the sha256 of the
//      file's text before and after — the log is the truth, so it goes first;
//   3. the new text is written to a temporary file, flushed to disk, and renamed over
//      the old one — a rename is atomic, so the file is either the old one or the new
//      one, never half of each.
//
// A power cut between 2 and 3 leaves a log line and an old file. On the next start
// `reconcile` sees the file still has the `fileBefore` hash and writes it again. A file
// with neither hash was changed by hand (a fresh export from sw5e.com) and is left alone:
// the owner's own edit wins over a replay.
//
// Nothing computed is written (ADR 0003): only the person's choice.
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, openSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { levelUpMissing, type Author, type LevelUpChoice, type LevelUpPlan, type RawChange, type RawChoice, type RawEvent, type RawNote } from '@holotable/protocol';
import type { RawCharacter } from '../../../packages/schema/src/rawCharacter.js';
import { computeSheet, levelUpPlan, listFeats } from '../../../packages/engine/src/index.js';
import type { Compendium, SpeciesDoc } from '../../../packages/compendium/src/index.js';
import type { Log } from './log.js';

export const sha = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

const fileOf = (dir: string, slug: string): string => join(dir, `${slug}.json`);

/** A slug is a file name the server made itself: letters, digits and dashes, nothing else. */
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;

function getAt(root: unknown, path: (string | number)[]): unknown {
  let at: unknown = root;
  for (const key of path) {
    if (typeof at !== 'object' || at === null) return undefined;
    at = (at as Record<string | number, unknown>)[key];
  }
  return at;
}

function setAt(root: Record<string, unknown>, path: (string | number)[], value: unknown): void {
  let at: Record<string | number, unknown> = root;
  path.slice(0, -1).forEach((key) => {
    const next = at[key];
    if (typeof next !== 'object' || next === null) at[key] = {};
    at = at[key] as Record<string | number, unknown>;
  });
  const last = path.at(-1);
  if (last !== undefined) at[last] = value;
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The file's text after `changes`, in the file's own layout: one line stays one line. */
export function changedText(text: string, changes: RawChange[]): string | { refused: string } {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { refused: 'файл персонажа не читається як JSON — спершу полагодь його' };
  }
  for (const change of changes) {
    if (!same(getAt(data, change.path), change.from)) {
      return { refused: `файл персонажа змінився, поки ти вибирав (${change.path.join('.')}) — онови сторінку й вибери ще раз` };
    }
    setAt(data, change.path, change.to);
  }
  const indent = /^\{\s*\n(\s+)"/.exec(text)?.[1];
  return `${JSON.stringify(data, null, indent)}${text.endsWith('\n') ? '\n' : ''}`;
}

/** Text to a temporary file, flushed, then renamed over the target: never half a file. */
export function writeAtomic(path: string, text: string): void {
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, text, 'utf8');
  const fd = openSync(temporary, 'r+');
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(temporary, path);
}

/**
 * Writes `changes` into the character's file: copy, log line, file. Returns the log
 * line, or why nothing was written.
 */
export function writeRaw(
  dir: string,
  log: Log,
  slug: string,
  changes: RawChange[],
  text: string,
  author: Author,
  undoes?: string,
): RawEvent | { refused: string } {
  if (!SLUG.test(slug)) return { refused: 'такого персонажа немає' };
  const file = fileOf(dir, slug);
  if (!existsSync(file)) return { refused: 'файла цього персонажа немає' };
  const before = readFileSync(file, 'utf8');
  const after = changedText(before, changes);
  if (typeof after !== 'string') return after;
  writeAtomic(`${file}.bak`, before);
  const event: RawEvent = {
    id: randomUUID(),
    at: Date.now(),
    author,
    type: 'character.raw',
    character: slug,
    changes,
    text,
    fileBefore: sha(before),
    fileAfter: sha(after),
    ...(undoes === undefined ? {} : { undoes }),
  };
  log.append(event);
  writeAtomic(file, after);
  return event;
}

/** Takes a written choice back: the same changes the other way, as a new line. */
export function undoRaw(
  dir: string,
  log: Log,
  events: RawEvent[],
  id: string,
  author: Author,
): RawEvent | { refused: string } {
  const event = events.find((e) => e.id === id);
  if (event === undefined) return { refused: 'такого запису немає' };
  if (event.undoes !== undefined) return { refused: 'це вже відкат — щоб повернути, вибери ще раз' };
  if (events.some((e) => e.undoes === id)) return { refused: 'цей вибір уже відкочено' };
  const back = [...event.changes].reverse().map((c) => ({ path: c.path, from: c.to, to: c.from }));
  return writeRaw(dir, log, event.character, back, `відкат: ${event.text}`, author, id);
}

/**
 * After a restart: writes again whatever the log holds but a file lost to a power cut.
 * Per character, it finds where the file stands in the chain of its log lines and
 * replays the lines after that point. A file the chain does not know was edited by hand
 * and is not touched. Returns what it restored, in words, for the console.
 */
export function reconcileRaw(dir: string, events: RawEvent[]): string[] {
  const said: string[] = [];
  const bySlug = new Map<string, RawEvent[]>();
  for (const e of events) bySlug.set(e.character, [...(bySlug.get(e.character) ?? []), e]);
  for (const [slug, chain] of bySlug) {
    const file = fileOf(dir, slug);
    if (!SLUG.test(slug) || !existsSync(file)) continue;
    let text = readFileSync(file, 'utf8');
    const now = sha(text);
    let from = -1;
    for (let i = chain.length - 1; i >= 0; i -= 1) {
      if (chain[i]?.fileAfter === now) { from = i + 1; break; }
    }
    if (from === -1) {
      // Neither hash: the file was replaced by hand (a fresh export). That is the owner's
      // call, not a lost write, and nothing is said about it.
      if (chain[0]?.fileBefore !== now) continue;
      from = 0;
    }
    let replayed = 0;
    for (const e of chain.slice(from)) {
      if (sha(text) !== e.fileBefore) break;
      const next = changedText(text, e.changes);
      if (typeof next !== 'string' || sha(next) !== e.fileAfter) break;
      text = next;
      replayed += 1;
    }
    if (replayed > 0) {
      writeAtomic(file, text);
      said.push(`${slug}: відновлено ${replayed} ${replayed === 1 ? 'запис' : 'записи'}, що не встигли лягти у файл`);
    }
  }
  return said;
}

/** The feed's lines about written choices, oldest first. */
export function rawNotes(events: RawEvent[]): RawNote[] {
  const undone = new Set(events.flatMap((e) => (e.undoes === undefined ? [] : [e.undoes])));
  return events.map((e) => ({
    id: e.id, at: e.at, character: e.character, text: e.text,
    isUndo: e.undoes !== undefined, undone: undone.has(e.id),
  }));
}

const ABILITY_UK: Record<string, string> = {
  Strength: 'Сила', Dexterity: 'Спритність', Constitution: 'Статура',
  Intelligence: 'Інтелект', Wisdom: 'Мудрість', Charisma: 'Харизма',
};

const capital = (name: string): string => `${name.charAt(0).toUpperCase()}${name.slice(1).toLowerCase()}`;

/**
 * The changes a choice makes, worked out from the file and the book, or why it cannot be
 * made. Species "+1 of your choice": the sheet then keeps the species' whole increase,
 * as sw5e.com does (Sandra's Human: `{ Charisma: 2, Wisdom: 1, Dexterity: 1 }`), so the
 * fixed part is written along with the chosen one.
 */
export function choiceChanges(
  raw: Record<string, unknown>,
  compendium: Compendium,
  choice: RawChoice,
): { changes: RawChange[]; text: string } | { refused: string } {
  if (choice.kind === 'level-up') return levelUpChanges(raw as unknown as RawCharacter, compendium, choice);
  if (choice.kind === 'feat-ability') return featChanges(raw as unknown as RawCharacter, compendium, choice.feat, choice.ability);
  const species = raw['species'] as { name?: string; abilityScoreImprovement?: Record<string, number>; abilityScoreImprovementSelectedOption?: number } | undefined;
  if (species?.name === undefined) return { refused: 'у листі немає виду' };
  const chosen = species.abilityScoreImprovement ?? {};
  if (Object.keys(chosen).length > 0) return { refused: 'приріст виду вже вибрано' };
  const doc = compendium.get('species', species.name) as SpeciesDoc | undefined;
  const option = doc?.abilityScoreIncreaseOptions?.[species.abilityScoreImprovementSelectedOption ?? 0];
  if (option === undefined) return { refused: `у книзі немає приросту виду «${species.name}»` };
  const map: Record<string, number> = {};
  let placed = false;
  for (const increase of option.increases) {
    const names = (increase.abilities ?? []).map((n) => capital(String(n)));
    if (names.length === 1 && names[0] !== undefined) {
      map[names[0]] = (map[names[0]] ?? 0) + increase.amount;
    } else if (names.length > 1 && !placed) {
      if (!names.includes(choice.ability)) {
        return { refused: `вид «${species.name}» не дає вибору «${ABILITY_UK[choice.ability] ?? choice.ability}»` };
      }
      map[choice.ability] = (map[choice.ability] ?? 0) + increase.amount;
      placed = true;
    } else {
      // "Any ability", or a second choice: that is the level-up screen's job (F-136).
      return { refused: `вид «${species.name}» дає такий вибір, якого застосунок ще не вміє записати` };
    }
  }
  if (!placed) return { refused: `вид «${species.name}» не дає вибору «${ABILITY_UK[choice.ability] ?? choice.ability}»` };
  return {
    changes: [{ path: ['species', 'abilityScoreImprovement'], from: chosen, to: map }],
    text: `приріст виду ${species.name}: +1 ${ABILITY_UK[choice.ability] ?? choice.ability}`,
  };
}

/** What the level-up screen needs for class `index`: the engine's plan, the sheet one level up. */
export function planFor(raw: RawCharacter, compendium: Compendium, index: number): LevelUpPlan | null {
  return levelUpPlan(raw, compendium, (r) => computeSheet(r, compendium), index);
}

/**
 * One level in a class, every choice of it in one log line (F-136) — so one "undo" takes
 * the whole level back. Each change is the sw5e.com field it belongs in: the class's
 * level and hit point rolls, the improvement or feat, the archetype, the powers (in the
 * class's list or the archetype's, wherever the sheet keeps them), the maneuvers; and one
 * unspent level fewer, when the sheet had one waiting.
 */
export function levelUpChanges(
  raw: RawCharacter,
  compendium: Compendium,
  choice: LevelUpChoice,
): { changes: RawChange[]; text: string } | { refused: string } {
  const plan = planFor(raw, compendium, choice.classIndex);
  const cls = raw.classes[choice.classIndex];
  if (plan === null || cls === undefined) return { refused: 'далі рівнів у цьому класі немає' };
  const missing = levelUpMissing(plan, choice);
  if (missing.length > 0) return { refused: missing.join('; ') };
  const at = (...rest: (string | number)[]): (string | number)[] => ['classes', choice.classIndex, ...rest];
  const changes: RawChange[] = [
    { path: at('levels'), from: cls.levels, to: cls.levels + 1 },
    { path: at('hitPoints'), from: cls.hitPoints, to: [...(cls.hitPoints ?? []), choice.hitPoints] },
  ];
  const said: string[] = [`ХП ${choice.hitPoints}`];
  if (choice.improvement !== undefined) {
    const entry = 'feat' in choice.improvement
      ? { type: 'Feat' as const, name: choice.improvement.feat }
      : {
        type: 'Ability Score Improvement' as const,
        abilitiesIncreased: Object.entries(choice.improvement.abilities).filter(([, v]) => v > 0).map(([name, value]) => ({ name, value })),
      };
    changes.push({ path: at('abilityScoreImprovements'), from: cls.abilityScoreImprovements, to: [...(cls.abilityScoreImprovements ?? []), entry] });
    said.push('feat' in choice.improvement
      ? `риса ${choice.improvement.feat}`
      : Object.entries(choice.improvement.abilities).filter(([, v]) => v > 0).map(([k, v]) => `+${v} ${ABILITY_UK[k] ?? k}`).join(', '));
  }
  if (choice.archetype !== undefined) {
    changes.push({ path: at('archetype'), from: cls.archetype, to: { name: choice.archetype } });
    said.push(choice.archetype);
  }
  if (plan.powers !== null && (choice.powers ?? []).length > 0) {
    const field = plan.powers.kind === 'force' ? 'forcePowers' : 'techPowers';
    const owner = plan.powers.where === 'class' ? cls : cls.archetype;
    const path = plan.powers.where === 'class' ? at(field) : at('archetype', field);
    const before = owner?.[field];
    changes.push({ path, from: before, to: [...(before ?? []), ...(choice.powers ?? [])] });
    said.push(`сили: ${(choice.powers ?? []).join(', ')}`);
  }
  if (plan.maneuvers !== null && (choice.maneuvers ?? []).length > 0) {
    changes.push({ path: at('maneuvers'), from: cls.maneuvers, to: [...(cls.maneuvers ?? []), ...(choice.maneuvers ?? [])] });
    said.push(`маневри: ${(choice.maneuvers ?? []).join(', ')}`);
  }
  const unspent = raw.currentStats.unspentLevels ?? 0;
  if (unspent > 0) changes.push({ path: ['currentStats', 'unspentLevels'], from: unspent, to: unspent - 1 });
  return { changes, text: `рівень ${cls.name} ${cls.levels} → ${cls.levels + 1}: ${said.join(' · ')}` };
}

/**
 * A feat's "+1 of your choice" (F-138). sw5e.com has no field for it, so it goes into our
 * own namespace (ADR 0001): `holotable.featIncreases[feat] = ability`. Only for a feat the
 * character has and an ability the feat offers.
 */
export function featChanges(
  raw: RawCharacter,
  compendium: Compendium,
  feat: string,
  ability: string,
): { changes: RawChange[]; text: string } | { refused: string } {
  const has = listFeats(raw).includes(feat);
  if (!has) return { refused: `риси «${feat}» у персонажа немає` };
  const options = compendium.get('feat', feat)?.['abilityScoreIncreases'];
  if (!Array.isArray(options) || options.length < 2 && options[0] !== 'any') return { refused: `риса «${feat}» вибору приросту не дає` };
  const allowed = options.includes('any') || options.some((o) => capital(String(o)) === ability);
  if (!allowed) return { refused: `риса «${feat}» не дає вибору «${ABILITY_UK[ability] ?? ability}»` };
  if (raw.holotable?.featIncreases?.[feat] !== undefined) return { refused: 'цей приріст уже вибрано' };
  const before = raw.holotable;
  return {
    changes: [{
      path: ['holotable'],
      from: before,
      to: { ...(before ?? {}), version: before?.version ?? 1, featIncreases: { ...(before?.featIncreases ?? {}), [feat]: ability } },
    }],
    text: `приріст риси ${feat}: +1 ${ABILITY_UK[ability] ?? ability}`,
  };
}
