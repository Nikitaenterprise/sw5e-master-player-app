// Test for F-192. A commit cannot pass a red check, and a push is checked on clean
// machines. Fails when the hook, the stamp or the GitHub workflow stops doing its part.
import { afterAll, describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { STAMP, begin, end, fingerprint, guard, isCommit, isGreen } from '../tools/green-check.js';

const root = join(import.meta.dirname, '..');
const read = (path: string): string => readFileSync(join(root, path), 'utf8');
const call = (command: string): string => JSON.stringify({ tool_name: 'Bash', tool_input: { command } });

const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

/** A small repository of its own: no test touches the stamp of the real one. */
function repository(files: Record<string, string> = { 'a.txt': 'один\n', 'b.txt': 'два\n' }): string {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f192-'));
  made.push(dir);
  execFileSync('git', ['init', '-q'], { cwd: dir });
  writeFileSync(join(dir, '.gitignore'), '.cache/\n');
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
}

describe('F-192 · червона перевірка не потрапляє в коміт', () => {
  it('без перевірки коміт зупинено, і сказано, що робити', () => {
    const dir = repository();
    const said = guard(dir, call('git add -A && git commit -m "F-999 щось"'));
    expect(said).toContain('Коміт зупинено');
    expect(said).toContain('npm run check');
  });

  it('після зеленої перевірки коміт проходить', () => {
    const dir = repository();
    begin(dir);
    expect(end(dir)).toBe('stamped');
    expect(guard(dir, call('git commit -m x'))).toBeNull();
  });

  it('змінив файл після перевірки — коміт знову зупинено; повернув — проходить', () => {
    const dir = repository();
    begin(dir);
    end(dir);
    writeFileSync(join(dir, 'a.txt'), 'інше\n');
    expect(isGreen(dir)).toBe(false);
    writeFileSync(join(dir, 'a.txt'), 'один\n');
    expect(isGreen(dir)).toBe(true);
    writeFileSync(join(dir, 'новий.txt'), 'ще не в git\n');
    expect(isGreen(dir), 'новий файл теж мусить бути перевірений').toBe(false);
  });

  it('червона перевірка забирає стару позначку: вчорашнє «зелене» не рятує', () => {
    const dir = repository();
    begin(dir);
    end(dir);
    begin(dir); // the check starts again and falls halfway: `end` is never reached
    expect(existsSync(join(dir, STAMP))).toBe(false);
    expect(isGreen(dir)).toBe(false);
  });

  it('файли змінились, поки перевірка йшла, — позначки немає', () => {
    const dir = repository();
    begin(dir);
    writeFileSync(join(dir, 'b.txt'), 'змінено під час перевірки\n');
    expect(end(dir)).toBe('changed');
    expect(isGreen(dir)).toBe(false);
  });

  it('позначка з копії дійсна в теці власника — навіть із кінцями рядків Windows', () => {
    const copy = repository({ 'запуск.bat': 'echo 1\necho 2\n' });
    const own = repository({ 'запуск.bat': 'echo 1\r\necho 2\r\n' });
    expect(fingerprint(copy)).toBe(fingerprint(own));
    begin(copy);
    end(copy);
    mkdirSync(join(own, '.cache'), { recursive: true });
    writeFileSync(join(own, STAMP), readFileSync(join(copy, STAMP)));
    expect(isGreen(own)).toBe(true);
  });

  it('тека без git перевіряється теж: позначки немає, але й помилки немає', () => {
    const dir = mkdtempSync(join(tmpdir(), 'holotable-f192-zip-'));
    made.push(dir);
    begin(dir);
    expect(end(dir)).toBe('no-git');
  });

  it('упізнає коміт у будь-якому записі й не чіпає решту команд', () => {
    for (const yes of [
      'git commit -m x', 'git add . && git commit', 'cd apps; git commit --amend', 'git -C . commit -m x',
      'git -c user.name="Ім я" -c core.x=1 commit', '(git commit)', 'git --no-pager commit -F -',
    ]) expect(isCommit(yes), yes).toBe(true);
    for (const no of [
      'git log --grep commit', 'git status', 'git show HEAD', 'npm run check', 'git commit-tree HEAD', 'echo legit commit',
    ]) expect(isCommit(no), no).toBe(false);
  });

  it('хук підключено, і справжній процес відповідає кодом 2, який зупиняє виклик', () => {
    const settings = JSON.parse(read('.claude/settings.json')) as {
      hooks: { PreToolUse: { matcher: string; hooks: { command: string }[] }[] };
    };
    const ours = settings.hooks.PreToolUse.find((h) => h.hooks.some((x) => x.command.includes('tools/green-check.ts')));
    expect(ours?.matcher.split('|')).toContain('Bash');

    const dir = repository();
    mkdirSync(join(dir, 'tools'));
    writeFileSync(join(dir, 'tools', 'green-check.ts'), read('tools/green-check.ts'));
    const run = (command: string): { status: number | null; stderr: string } =>
      spawnSync(process.execPath, [join(dir, 'tools', 'green-check.ts'), 'guard'], { input: call(command), encoding: 'utf8' });
    const stopped = run('git commit -m x');
    expect(stopped.status, stopped.stderr).toBe(2);
    expect(stopped.stderr).toContain('Коміт зупинено');
    expect(run('git status').status).toBe(0);
  });

  it('`npm run check` ставить позначку лише після типів, лінтера, тестів, збірки й кнопок у браузері', () => {
    const { scripts } = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
    expect(scripts['check']?.split(' && ')).toEqual([
      'node tools/green-check.ts begin', 'npm run typecheck', 'npm run lint', 'npm run test', 'npm run build', 'npm run browser', 'node tools/green-check.ts end',
    ]);
  });
});

describe('F-192 · кожен пуш перевіряє GitHub', () => {
  const workflow = read('.github/workflows/check.yml');

  it('на чистих Windows і Mac, із чистого встановлення, повною перевіркою', () => {
    for (const part of ['windows-latest', 'macos-latest', 'npm ci', 'npm run check', 'node tools/full-check.mjs', 'push:']) {
      expect(workflow, `у .github/workflows/check.yml немає «${part}»`).toContain(part);
    }
  });

  it('без права щось міняти, і чужий код закріплено за комітом, а не за тегом', () => {
    expect(workflow).toMatch(/permissions:\n {2}contents: read\n/);
    expect(workflow).not.toMatch(/:\s*write\b/);
    const used = [...workflow.matchAll(/uses: (\S+)/g)].map((m) => m[1] ?? '');
    expect(used.length).toBeGreaterThan(0);
    for (const action of used) expect(action).toMatch(/^actions\/[a-z-]+@[0-9a-f]{40}$/);
  });
});
