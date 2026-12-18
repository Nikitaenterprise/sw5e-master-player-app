// The owner's story folder (F-161).
//
// The session material — scenes, NPCs, secrets — never enters this repository
// (CLAUDE.md, the prohibitions): the repository is open to the players, one of whom
// commits to it, and the event log in state/ goes into git with every closed session.
// So the app only READS a folder of the owner's own, next to the repository, and
// writes nothing anywhere: not a file, not a log line, not a commit.
//
// Who may read it is decided one layer up, in index.ts: the endpoints answer only to
// loopback, which is the same rule that gives out the GM role (guard.ts). The phones
// at the table are on the network, so for them the story does not exist.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { storyBlocksIn, type StoryRow, type StorySource } from '@holotable/protocol';

/** What the GM may open: plain text that the Markdown renderer can show. */
const SUFFIXES = ['.md', '.txt'];

/** Pictures of the session: handouts to put on the television (F-162). */
const PICTURES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

/**
 * How deep the folder is walked. The owner keeps a session in a folder of its own with
 * the pictures in a folder under that, so two levels below the top is the real case and
 * three is room to spare. Deeper is someone's archive, not a session.
 */
const DEPTH = 3;

/** The most pictures shown at once. */
export const STORY_PICTURES_SHOWN = 120;

/** The most files one folder offers, so a stray archive cannot fill the screen. */
export const STORY_FILES_SHOWN = 40;

/** The biggest file read at once. A session of the owner's is tens of kilobytes. */
export const STORY_MAX_BYTES = 4_000_000;

export interface StoryFile {
  name: string;
  /** Last change, in milliseconds, so the newest can be offered first. */
  modified: number;
  size: number;
}

export interface StoryList {
  /** Shown to the GM, so a missing folder can be fixed without guessing. */
  dir: string;
  files: StoryFile[];
  /** Pictures, by path inside the folder, so a session can keep its own subfolder. */
  pictures: StoryFile[];
  problem: string | null;
}

/**
 * Where the material lives: the folder beside the repository. The path is relative, so
 * nothing on the owner's machine is written into the code, and another computer with
 * the same layout works without changes. `HOLOTABLE_STORY_DIR` moves it elsewhere.
 */
export function storyDir(repoDir: string, env: NodeJS.ProcessEnv = process.env): string {
  const said = env['HOLOTABLE_STORY_DIR'];
  return said !== undefined && said !== '' ? said : join(repoDir, '..', 'Сесії');
}

/**
 * Everything the folder holds, walked a few levels down: text newest first, pictures by
 * path so one session's folder stays together. A missing folder is said out loud, not
 * thrown — the owner may simply not have made it yet.
 */
export function listStory(dir: string): StoryList {
  const empty = { dir, files: [], pictures: [] };
  if (!existsSync(dir)) {
    return { ...empty, problem: `теки ${dir} немає — поклади туди файли сесії (.md або .txt)` };
  }
  const files: StoryFile[] = [];
  const pictures: StoryFile[] = [];
  let trouble: string | null = null;
  const walk = (at: string, under: string, depth: number): void => {
    let entries: string[];
    try {
      entries = readdirSync(at);
    } catch (error) {
      if (trouble === null) trouble = `теку ${at} не вдалось прочитати: ${(error as Error).message}`;
      return;
    }
    for (const entry of entries) {
      if (entry.startsWith('.')) continue;
      const full = join(at, entry);
      const shown = under === '' ? entry : `${under}/${entry}`;
      let info;
      try {
        info = statSync(full);
      } catch {
        continue;
      }
      if (info.isDirectory()) {
        if (depth < DEPTH) walk(full, shown, depth + 1);
        continue;
      }
      if (!info.isFile()) continue;
      const lower = entry.toLowerCase();
      const one = { name: shown, modified: info.mtimeMs, size: info.size };
      if (SUFFIXES.some((x) => lower.endsWith(x))) files.push(one);
      else if (Object.keys(PICTURES).some((x) => lower.endsWith(x))) pictures.push(one);
    }
  };
  walk(dir, '', 1);
  files.sort((a, b) => b.modified - a.modified);
  pictures.sort((a, b) => a.name.localeCompare(b.name, 'uk'));
  const problem = trouble ?? (files.length === 0 ? `у теці ${dir} немає файлів .md чи .txt` : null);
  return {
    dir,
    files: files.slice(0, STORY_FILES_SHOWN),
    pictures: pictures.slice(0, STORY_PICTURES_SHOWN),
    problem,
  };
}

/**
 * One file's text. The name is not sanitized but MATCHED: it must be one of the names
 * the folder itself just gave, so no path can be built out of it ("..", a slash, a link
 * to somewhere else) — whatever arrives, only a file of this folder is ever opened.
 */
export function readStory(dir: string, name: string): { name: string; text: string } | { error: string } {
  const listed = listStory(dir).files.find((f) => f.name === name);
  if (listed === undefined) return { error: 'такого файла в теці сюжету немає' };
  if (listed.size > STORY_MAX_BYTES) return { error: 'файл завеликий, щоб показати його на екрані' };
  try {
    return { name: listed.name, text: readFileSync(join(dir, listed.name), 'utf8') };
  } catch (error) {
    return { error: `файл не прочитався: ${(error as Error).message}` };
  }
}

/**
 * One picture, for the television. Matched against the listing exactly as the text is,
 * so the name can only ever name a picture of this folder. The bytes are not read here:
 * the server streams the file, and this says which file and what it is.
 */
export function findPicture(dir: string, name: string): { path: string; type: string; size: number } | { error: string } {
  const listed = listStory(dir).pictures.find((p) => p.name === name);
  if (listed === undefined) return { error: 'такої картинки в теці сюжету немає' };
  const dot = listed.name.slice(listed.name.lastIndexOf('.')).toLowerCase();
  const type = PICTURES[dot];
  if (type === undefined) return { error: 'невідомий тип картинки' };
  return { path: join(dir, ...listed.name.split('/')), type, size: listed.size };
}

/**
 * The owner's own creatures, ships and things, read out of the machine blocks of his story
 * files (F-188). This is what makes the search lists grow: he starts a fight by hand and a
 * creature he invented last night is there beside the bestiary, marked as his.
 *
 * Read, never written, like everything else here. Files are parsed on demand and kept by
 * their size and mtime, so a search during a fight costs nothing while nothing changed —
 * and picks up a statblock he added to the file a minute ago.
 */
const cache = new Map<string, { at: number; size: number; rows: StoryRow[] }>();

/** The most statblocks the lists carry at once: his sessions, not an archive. */
export const STORY_SOURCES_MAX = 200;

export function storySources(dir: string): { sources: StorySource[]; problems: string[] } {
  const sources: StorySource[] = [];
  const problems: string[] = [];
  for (const file of listStory(dir).files) {
    if (sources.length >= STORY_SOURCES_MAX) break;
    if (file.size > STORY_MAX_BYTES) continue;
    const known = cache.get(file.name);
    let rows: StoryRow[];
    if (known !== undefined && known.at === file.modified && known.size === file.size) {
      rows = known.rows;
    } else {
      let text: string;
      try {
        text = readFileSync(join(dir, ...file.name.split('/')), 'utf8');
      } catch {
        continue;
      }
      // A block with no machine rows is the common case — most files have none at all.
      const read = storyBlocksIn(text);
      rows = read.rows;
      cache.set(file.name, { at: file.modified, size: file.size, rows });
      for (const problem of read.problems) problems.push(`${file.name}: ${problem}`);
    }
    for (const row of rows) {
      if (sources.length >= STORY_SOURCES_MAX) break;
      sources.push({ file: file.name, row });
    }
  }
  return { sources, problems };
}
