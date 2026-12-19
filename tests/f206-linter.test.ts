// Test for F-206. The linter finds the mistakes it was brought in for.
//
// A linter that is quiet may be quiet because all is well, or because a rule was switched
// off, the types were not read, or the files were not looked at. So it is given a file with
// the three mistakes that matter here, under the project's own settings.
import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const dir = mkdtempSync(join(tmpdir(), 'holotable-f206-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** The project in small: its settings, its tools, and one file of a screen. */
function lint(code: string, installed = true): { status: number | null; said: string } {
  const project = mkdtempSync(join(dir, 'p-'));
  for (const name of ['.oxlintrc.json', 'tsconfig.json']) cpSync(join(root, name), join(project, name));
  mkdirSync(join(project, 'tools'));
  cpSync(join(root, 'tools', 'lint.mjs'), join(project, 'tools', 'lint.mjs'));
  mkdirSync(join(project, 'apps', 'web', 'src'), { recursive: true });
  writeFileSync(join(project, 'apps', 'web', 'src', 'Screen.tsx'), code);
  // A junction: the only link Windows makes without administrator rights.
  if (installed) symlinkSync(join(root, 'node_modules'), join(project, 'node_modules'), 'junction');
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(project, 'tools', 'lint.mjs')], { encoding: 'utf8' });
  return { status, said: stdout + stderr };
}

const screen = (body: string): string => `import { useEffect, useState, type JSX } from 'react';
export function Screen({ who }: { who: string }): JSX.Element {
  const [text, setText] = useState('');
${body}
  return <p>{text}</p>;
}
`;

describe('F-206 лінтер ловить те, заради чого його поставлено', () => {
  it('чистий екран — мовчить', () => {
    const { status, said } = lint(screen('  useEffect(() => { setText(who); }, [who]);'));
    expect(status, said).toBe(0);
  });

  it('екран памʼятає старе: забули, від чого залежить ефект', () => {
    const { status, said } = lint(screen('  useEffect(() => { setText(who); }, []);'));
    expect(status).not.toBe(0);
    expect(said).toContain('exhaustive-deps');
  });

  it('екран упаде: хук викликано за умовою', () => {
    const { status, said } = lint(screen("  if (who === '') return <p />;\n  useEffect(() => { setText(who); }, [who]);"));
    expect(status).not.toBe(0);
    expect(said).toContain('rules-of-hooks');
  });

  it('помилка зникне мовчки: на обіцянку ніхто не чекає', () => {
    const { status, said } = lint(screen("  const ask = (): void => { fetch('/api').then(() => setText(who)); };\n  useEffect(ask);"));
    expect(status).not.toBe(0);
    expect(said).toContain('no-floating-promises');
  });

  it('взяли нову версію й не перевстановили — сказано, що робити, а не «oxlint не знайдено»', () => {
    const { status, said } = lint(screen(''), false);
    expect(status).toBe(1);
    expect(said).toContain('ВСТАНОВИТИ.bat');
  });

  it('лінтер — лише для розробки: за столом його немає', () => {
    const { dependencies = {} } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { dependencies?: Record<string, string> };
    expect(Object.keys(dependencies).filter((name) => name.startsWith('oxlint'))).toEqual([]);
  });
});
