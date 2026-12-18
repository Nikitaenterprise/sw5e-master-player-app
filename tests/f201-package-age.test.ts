// Test for F-201. npm does not install a version younger than a week.
//
// The setting is one line that nothing on the screen depends on, so its loss would go
// unnoticed. npm itself is asked as well as the file: a misspelt name in .npmrc is
// silently ignored, and the file would still look right.
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const DAYS = 7;

describe('F-201 нові версії пакетів — не раніше ніж за тиждень', () => {
  it('у .npmrc проєкту стоїть тиждень', () => {
    const lines = readFileSync(join(root, '.npmrc'), 'utf8').split(/\r?\n/);
    expect(lines).toContain(`min-release-age=${String(DAYS)}`);
  });

  // `npm run check` tells its children where npm lies; started without npm there is nobody to ask.
  const npm = process.env['npm_execpath'];
  it.skipIf(npm === undefined)('сам npm розуміє це налаштування', () => {
    const answer = execFileSync(process.execPath, [npm as string, 'config', 'get', 'min-release-age'], {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    });
    expect(answer.trim()).toBe(String(DAYS));
  });

  it('правило 10 каже і про тиждень, і про виняток для латки безпеки', () => {
    const rule = /^10\. .*(?:\n {3}.*)*/m.exec(readFileSync(join(root, 'CLAUDE.md'), 'utf8'))?.[0] ?? '';
    expect(rule).toContain('тижня');
    expect(rule).toContain('--min-release-age=0');
  });
});
