// A commit cannot pass a red check (F-192).
//
// The rule "do not commit when ПЕРЕВІРИТИ.bat is red" stood in CLAUDE.md from day one
// and was still broken: F-161…F-163 went in red, and nobody noticed for a day, because
// nobody had run the check. A rule nobody enforces is a wish (F-034), so this enforces it.
//
// `npm run check` starts with `begin` and ends with `end`. Between them the types, the
// tests and the build ran; if all were green, `end` leaves a stamp: the fingerprint of
// exactly the files that were checked. The commit hook (.claude/settings.json) then
// compares the stamp with the files as they are now.
//
// A stamp, and not a second run of the check inside the hook, for one reason: an AI
// session often cannot run the check in the owner's folder at all — it checks in a copy
// (CLAUDE.md, "npm install"). The fingerprint is taken from the content and not from
// dates or paths, so the stamp of the copy is valid in the original.
//
//   node tools/green-check.ts begin | end | guard
//
// Plain `node` runs this: Node 26 drops the types by itself. Keep the syntax erasable.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Where the stamps lie: `.cache/` is ignored by git and survives a rebuild. */
export const STAMP = '.cache/green-check.json';
const STARTED = '.cache/check-started.json';

/**
 * One line for the content of everything git would see: tracked files and new ones that
 * are not ignored. Null outside a git repository — a downloaded zip can be checked too,
 * there is just nothing to commit from it.
 */
export function fingerprint(root: string): string | null {
  let listed: string;
  try {
    listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
      cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
  const names = [...new Set(listed.split('\0').filter((name) => name !== ''))].sort();
  const all = createHash('sha256');
  for (const name of names) {
    let body: Buffer;
    try {
      body = readFileSync(join(root, name));
    } catch {
      continue; // deleted from the folder but not yet from the index
    }
    // Windows keeps the launchers with CRLF and a copy may hold them with LF
    // (.gitattributes): that is the same file, so line endings do not count.
    const same = body.includes(0) ? body : Buffer.from(body.toString('latin1').replaceAll('\r\n', '\n'), 'latin1');
    all.update(name).update('\0').update(createHash('sha256').update(same).digest('hex')).update('\n');
  }
  return all.digest('hex');
}

function read(root: string, file: string): string | null {
  try {
    const data = JSON.parse(readFileSync(join(root, file), 'utf8')) as unknown;
    if (typeof data !== 'object' || data === null || !('files' in data)) return null;
    return typeof data.files === 'string' ? data.files : null;
  } catch {
    return null;
  }
}

function write(root: string, file: string, files: string): void {
  mkdirSync(join(root, '.cache'), { recursive: true });
  writeFileSync(join(root, file), `${JSON.stringify({ files })}\n`);
}

/** The check starts: the old stamp is void, so a red run can never leave one behind. */
export function begin(root: string): void {
  rmSync(join(root, STAMP), { force: true });
  const files = fingerprint(root);
  if (files !== null) write(root, STARTED, files);
}

/** The check ended green. Files edited while it ran were not checked — then no stamp. */
export function end(root: string): 'stamped' | 'changed' | 'no-git' {
  const started = read(root, STARTED);
  rmSync(join(root, STARTED), { force: true });
  const files = fingerprint(root);
  if (files === null) return 'no-git';
  if (started !== files) return 'changed';
  write(root, STAMP, files);
  return 'stamped';
}

/** Whether these very files passed the whole check. */
export function isGreen(root: string): boolean {
  const files = fingerprint(root);
  return files !== null && read(root, STAMP) === files;
}

/** `git commit` anywhere in a shell line, with git's own options before the word. */
export function isCommit(command: string): boolean {
  const value = String.raw`(?:"[^"]*"|'[^']*'|[^\s"'])+`;
  return new RegExp(String.raw`(?:^|[\s;&|(])git(?:\s+-{1,2}${value}(?:\s+(?!-)(?!commit\b)${value})?)*\s+commit(?=$|[\s;&|)])`).test(command);
}

/** What the hook hears from Claude Code: the tool call, as JSON. */
function commandOf(input: string): string {
  try {
    const data = JSON.parse(input) as { tool_input?: { command?: unknown } } | null;
    return typeof data?.tool_input?.command === 'string' ? data.tool_input.command : '';
  } catch {
    return '';
  }
}

/** Null lets the call through; a text stops it and says what to do. */
export function guard(root: string, input: string): string | null {
  if (!isCommit(commandOf(input)) || isGreen(root)) return null;
  return 'Коміт зупинено: ці файли не пройшли повної перевірки (F-192).\n'
    + 'Запусти `npm run check` і коміть, коли він зелений. Змінив щось після перевірки — навіть документ — запусти ще раз.\n'
    + `Перевіряв в окремій копії — перенеси звідти файл ${STAMP}.\n`;
}

if (import.meta.main) {
  const root = join(import.meta.dirname, '..');
  const what = process.argv[2];
  if (what === 'begin') begin(root);
  else if (what === 'end') {
    if (end(root) === 'changed') {
      console.log('\n  Перевірка зелена, але файли змінились, поки вона йшла. Перед комітом запусти її ще раз.\n');
    }
  } else if (what === 'guard') {
    const stop = guard(root, readFileSync(0, 'utf8'));
    if (stop !== null) {
      process.stderr.write(stop);
      process.exitCode = 2; // the code that stops the call; any other lets it through
    }
  } else {
    console.error('node tools/green-check.ts begin | end | guard');
    process.exitCode = 1;
  }
}
