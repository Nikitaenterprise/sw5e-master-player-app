// Test for F-202. The rules name only files and folders that exist.
//
// CLAUDE.md forbade changing the format of `state/` without a migration in a folder that
// had never been there: a rule nobody could follow and nobody had noticed. A session reads
// these files first and believes them, so every path they name is checked here.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const decisions = readdirSync(join(root, 'docs', 'decisions')).filter((f) => f.endsWith('.md')).map((f) => `docs/decisions/${f}`);
const RULES = ['CLAUDE.md', 'docs/ПРОЦЕС.md', ...decisions];
/** The folders of this repository: `engine/x` in a text may be anything, `packages/x` may not. */
const OURS = new Set(['.claude', '.github', 'apps', 'docs', 'packages', 'screens', 'state', 'tests', 'tools', 'vendor']);

/** What a rule puts in backticks and means as a path of ours. */
function pathsIn(text: string): string[] {
  return [...new Set([...text.matchAll(/`([^`\n]+)`/g)].map((m) => m[1] as string))].filter((said) =>
    /^\S+$/.test(said) && (said.includes('/') ? OURS.has(said.split('/')[0] as string) : /\p{L}\.(?:bat|command|md)$/u.test(said)));
}

/** `session-NN.jsonl` and `*.json` stand for many files: one that fits is enough. */
function exists(path: string): boolean {
  // A document is often called by its name alone.
  if (!path.includes('/')) return ['', 'docs', 'docs/дизайн'].some((folder) => existsSync(join(root, folder, path)));
  const parts = path.replace(/\/$/, '').split('/');
  const last = parts.pop() as string;
  const folder = join(root, ...parts);
  if (!/NN|\*/.test(last)) return existsSync(join(folder, last));
  const pattern = last.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('NN', '\\d+').replaceAll('*', '.*');
  return existsSync(folder) && readdirSync(folder).some((name) => new RegExp(`^${pattern}$`).test(name));
}

describe('F-202 правила посилаються лише на те, що існує', () => {
  it('кожен файл і кожна тека, названі в правилах, є в проєкті', () => {
    const named = RULES.flatMap((file) => pathsIn(readFileSync(join(root, file), 'utf8')).map((path) => ({ file, path })));
    expect(named.length, 'шляхи в правилах знайдено').toBeGreaterThan(40);
    expect(named.filter(({ path }) => !exists(path)).map(({ file, path }) => `${file}: ${path}`)).toEqual([]);
  });

  it('вигадану теку ця перевірка помічає', () => {
    expect(pathsIn('лише в `packages/schema/src/nowhere/`, а `npm run check` і `type: hello` — не шляхи')).toEqual(['packages/schema/src/nowhere/']);
    expect(exists('packages/schema/src/nowhere/')).toBe(false);
    expect(exists('state/events/session-NN.jsonl')).toBe(true);
  });
});
