// One file to take away at the end of a session (F-180).
//
// How this feature was found. After the first real game the owner ran `git status` on
// the laptop, saved the four changed files and DELETED the repository. Nothing important
// died — but it survived because he knows `git status`, not because the app looked after
// it. "Make sure that does not happen next time."
//
// So closing a session now also writes ONE file holding all of state/, and the screen
// says in plain words which file it is and where it lies. Two decisions follow from the
// story above and are not details:
//
//  - the file lies BESIDE the repository, not inside it. Inside, deleting the repository
//    folder would take the file with it — which is exactly what happened — and it would
//    also stand among `??` in `git status`, which is the very noise this fights;
//  - it is written even when git fails. A failed commit is precisely when the file is
//    the only copy, so it must not be the thing that is skipped.
//
// The format is .zip: Windows Explorer opens it with a double click, with nothing
// installed. Written here by hand out of node:zlib — no dependency compiles anything
// (ADR 0004), and the archive reader of the compendium is built the same way.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';

/**
 * Every place the server writes, relative to `state/`, and what writes it.
 *
 * This list is the point of F-180, not decoration: a test holds it against the modules
 * that actually write, so a new feature cannot quietly start writing somewhere the owner
 * would never see. `state/holotable/` is the reason the list exists — it was the one
 * folder NOT in the repository, so it stood among `??` in `git status` and was a click
 * away from being lost with the folder.
 */
export const STATE_WRITERS: { module: string; path: string; what: string }[] = [
  { module: 'log.ts', path: 'events', what: 'журнал подій — єдине джерело правди (ADR 0002)' },
  { module: 'rawWrites.ts', path: 'characters', what: 'листи персонажів: вибори рівнів і правки за столом (F-135)' },
  { module: 'glossary.ts', path: 'i18n/uk/terms.json', what: 'глосарій, який власник править на екрані (F-033)' },
  { module: 'homebrew.ts', path: 'homebrew/items.json', what: 'хомбрю-предмети з редактора (F-068)' },
  { module: 'table.ts', path: 'holotable/table.json', what: 'хто кому рахує кидки (F-064)' },
];

/**
 * Where the one file goes: a folder beside the repository, like the story folder (F-161).
 * `HOLOTABLE_SAVE_DIR` moves it; the demo keeps its own inside `.cache/`, which git
 * ignores, so acceptance clicks leave nothing behind.
 */
export function saveDir(repoDir: string, env: NodeJS.ProcessEnv = process.env, demo = false): string {
  const said = env['HOLOTABLE_SAVE_DIR'];
  if (said !== undefined && said !== '') return said;
  if (demo) return join(repoDir, '.cache', 'demo', 'Збережені сесії');
  return join(repoDir, '..', 'Збережені сесії Holotable');
}

/** The name the owner reads in Explorer: which session, and from when. */
export function sessionFileName(session: number, when: Date): string {
  const two = (n: number): string => String(n).padStart(2, '0');
  const day = `${String(when.getFullYear())}-${two(when.getMonth() + 1)}-${two(when.getDate())}`;
  return `Сесія-${two(session)} від ${day}.zip`;
}

/** Every file under a folder, as paths relative to it, in a stable order. */
export function filesUnder(dir: string, under = ''): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir).sort((a, b) => a.localeCompare(b, 'en'))) {
    const full = join(dir, entry);
    const shown = under === '' ? entry : `${under}/${entry}`;
    let info;
    try {
      info = statSync(full);
    } catch {
      continue;
    }
    if (info.isDirectory()) out.push(...filesUnder(full, shown));
    // Temporary halves of an atomic write and the .bak of a sheet are not state: the
    // real file stands beside them, and both are ignored by git for the same reason.
    else if (info.isFile() && !entry.endsWith('.tmp') && !entry.endsWith('.bak')) out.push(shown);
  }
  return out;
}

/** DOS date and time, as a zip entry stores them. */
function dosTime(when: Date): { date: number; time: number } {
  const year = Math.max(1980, when.getFullYear());
  return {
    date: ((year - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate(),
    time: (when.getHours() << 11) | (when.getMinutes() << 5) | Math.floor(when.getSeconds() / 2),
  };
}

/**
 * Builds a zip in memory out of the given files. Small on purpose: state/ is tens of
 * kilobytes of JSON, so there is nothing to stream and nothing to tune. Every name is
 * written with the UTF-8 flag, so a Ukrainian file name opens right on Windows too.
 */
export function zipOf(files: { name: string; body: Buffer; when: Date }[]): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const sum = crc32(file.body);
    const packed = deflateRawSync(file.body, { level: 9 });
    // Deflate can come out bigger than the original on tiny files: then store it as is.
    const deflated = packed.length < file.body.length;
    const body = deflated ? packed : file.body;
    const { date, time } = dosTime(file.when);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // names are UTF-8
    local.writeUInt16LE(deflated ? 8 : 0, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(sum, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(file.body.length, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, body);
    const middle = Buffer.alloc(46);
    middle.writeUInt32LE(0x02014b50, 0);
    middle.writeUInt16LE(20, 4); // version made by
    middle.writeUInt16LE(20, 6); // version needed
    middle.writeUInt16LE(0x0800, 8);
    middle.writeUInt16LE(deflated ? 8 : 0, 10);
    middle.writeUInt16LE(time, 12);
    middle.writeUInt16LE(date, 14);
    middle.writeUInt32LE(sum, 16);
    middle.writeUInt32LE(body.length, 20);
    middle.writeUInt32LE(file.body.length, 24);
    middle.writeUInt16LE(name.length, 28);
    middle.writeUInt32LE(offset, 42);
    central.push(middle, name);
    offset += local.length + name.length + body.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

export type BundleResult =
  | { made: true; file: string; bytes: number; files: number }
  | { made: false; reason: string };

/**
 * Writes the one file for a session that has just been closed. Everything under
 * `state/` goes in, whatever it is: a feature that starts writing a new kind of file
 * there is covered without anybody remembering to come back here.
 */
export function writeSessionBundle(
  stateDir: string,
  intoDir: string,
  session: number,
  when: Date = new Date(),
): BundleResult {
  const names = filesUnder(stateDir);
  if (names.length === 0) return { made: false, reason: `у теці ${stateDir} немає файлів — зберігати нічого` };
  const files = [];
  for (const name of names) {
    try {
      const full = join(stateDir, ...name.split('/'));
      files.push({ name: `state/${name}`, body: readFileSync(full), when: statSync(full).mtime });
    } catch (error) {
      return { made: false, reason: `${name} не прочитався: ${(error as Error).message}` };
    }
  }
  const file = join(intoDir, sessionFileName(session, when));
  try {
    mkdirSync(intoDir, { recursive: true });
    const bytes = zipOf(files);
    // Written through a temporary name and renamed over, like every other write the app
    // makes: the light goes out in this house, and half a zip is worse than none.
    const temporary = `${file}.tmp`;
    writeFileSync(temporary, bytes);
    renameSync(temporary, file);
    return { made: true, file, bytes: bytes.length, files: files.length };
  } catch (error) {
    return { made: false, reason: `файл не записався: ${(error as Error).message}` };
  }
}

/** What the state folder is, relative to the repository — for the words on the screen. */
export const stateName = (repoDir: string, stateDir: string): string =>
  relative(repoDir, stateDir).split('\\').join('/') || 'state';
