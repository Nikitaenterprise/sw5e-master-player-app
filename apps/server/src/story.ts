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

/** What the GM may open: plain text that the Markdown renderer can show. */
const SUFFIXES = ['.md', '.txt'];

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

/** The folder's readable files, newest first. A missing folder is said out loud, not thrown. */
export function listStory(dir: string): StoryList {
  if (!existsSync(dir)) {
    return { dir, files: [], problem: `теки ${dir} немає — поклади туди файли сесії (.md або .txt)` };
  }
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch (error) {
    return { dir, files: [], problem: `теку ${dir} не вдалось прочитати: ${(error as Error).message}` };
  }
  const files: StoryFile[] = [];
  for (const name of entries) {
    if (!SUFFIXES.some((s) => name.toLowerCase().endsWith(s))) continue;
    let info;
    try {
      info = statSync(join(dir, name));
    } catch {
      continue;
    }
    if (!info.isFile()) continue;
    files.push({ name, modified: info.mtimeMs, size: info.size });
  }
  files.sort((a, b) => b.modified - a.modified);
  const problem = files.length === 0 ? `у теці ${dir} немає файлів .md чи .txt` : null;
  return { dir, files: files.slice(0, STORY_FILES_SHOWN), problem };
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
