// Reading the owner's files (F-194): the one door between the disk and the types.
//
// `JSON.parse(…) as RawCharacter` is a promise nobody checked: the compiler believes it,
// and a file with a lost comma stopped the server for the whole table. Here a file is
// either sound and typed, or a sentence saying what is wrong with it — never an exception.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { checkRawCharacter } from '../../../packages/schema/src/checkRawCharacter.js';
import { checkRawDeployment, type RawDeploymentSheet } from '../../../packages/schema/src/rawDeployment.js';
import { checkRawShip, type RawShip } from '../../../packages/schema/src/rawShip.js';
import type { RawCharacter } from '../../../packages/schema/src/rawCharacter.js';
import { checkRawCompanion, type RawCompanion } from '../../../packages/engine/src/companion.js';

export type Read<T> = { ok: true; value: T } | { ok: false; problem: string };

/** More than this many complaints about one file says no more than the first few do. */
const SAID = 3;

/** Where the text stops being JSON, in the owner's language; the parser itself speaks English. */
function whyNotJson(text: string, error: Error): string {
  if (text.trim() === '') return 'файл порожній';
  // Copied through a messenger or Word, the quotes turn into « » — it has happened
  // (docs/ПАСТКИ-ДАНИХ.md, 11), and then not one straight quote is left.
  if (!text.includes('"') && /[«»“”]/.test(text)) return 'лапки перетворились на « » — файл скопіювали як текст, потрібен сам файл';
  const at = Number(/position (\d+)/.exec(error.message)?.[1] ?? Number.NaN);
  if (error.message.includes('end of JSON') || at >= text.trimEnd().length) return 'файл обривається — схоже, зберігся не весь';
  if (Number.isNaN(at)) return 'десь у ньому зайвий або пропущений знак';
  const before = text.slice(0, at).split('\n');
  return `помилка в рядку ${String(before.length)}, знак ${String((before.at(-1)?.length ?? 0) + 1)}`;
}

/** One file: read, parsed and checked. The label is the path as the owner knows it. */
export function readChecked<T>(file: string, label: string, check: (data: unknown) => string[]): Read<T> {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return { ok: false, problem: code === 'ENOENT' ? `${label}: такого файла немає` : `${label} не відкривається (${String(code)})` };
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    return { ok: false, problem: `${label} зламаний: ${whyNotJson(text, error as Error)}` };
  }
  const problems = check(data);
  if (problems.length === 0) return { ok: true, value: data as T };
  const more = problems.length > SAID ? ` (і ще ${String(problems.length - SAID)})` : '';
  return { ok: false, problem: `${label}: ${problems.slice(0, SAID).join('; ')}${more}` };
}

export const readCharacter = (dir: string, slug: string): Read<RawCharacter> =>
  readChecked(join(dir, `${slug}.json`), `лист персонажа ${slug}.json`, checkRawCharacter);

export const readCompanion = (dir: string, slug: string): Read<RawCompanion> =>
  readChecked(join(dir, `${slug}.json`), `лист компаньйона ${slug}.json`, checkRawCompanion);

export const readShip = (dir: string, slug: string): Read<RawShip> =>
  readChecked(join(dir, `${slug}.json`), `лист корабля ${slug}.json`, checkRawShip);

export const readDeployment = (dir: string, slug: string): Read<RawDeploymentSheet> =>
  readChecked(join(dir, `${slug}.json`), `лист посад ${slug}.json`, checkRawDeployment);

/** Every sheet of a folder: the sound ones by slug, and what is wrong with the rest. */
export function readFolder<T>(dir: string, read: (dir: string, slug: string) => Read<T>): { sheets: Map<string, T>; problems: Map<string, string> } {
  const sheets = new Map<string, T>();
  const problems = new Map<string, string>();
  if (!existsSync(dir)) return { sheets, problems };
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const slug = basename(file, '.json');
    const one = read(dir, slug);
    if (one.ok) sheets.set(slug, one.value);
    else problems.set(slug, one.problem);
  }
  return { sheets, problems };
}
