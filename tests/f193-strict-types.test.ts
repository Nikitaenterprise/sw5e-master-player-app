// Test for F-193. The compiler checks as strictly as it can, and nobody switches it off
// in one line. The flags are tried on samples of broken code: a flag that stands in
// tsconfig.json but does nothing would not be worth its line.
import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

const root = join(import.meta.dirname, '..');
const dir = mkdtempSync(join(tmpdir(), 'holotable-f193-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** What each flag catches: a sample, the compiler's code, and the same in plain words. */
const SAMPLES: { name: string; code: string; error: string; what: string }[] = [
  { name: 'unused-local', error: 'TS6133', what: 'змінна, якою ніхто не користується',
    code: 'export function f(): number { const forgotten = 1; return 2; }' },
  { name: 'unused-parameter', error: 'TS6133', what: 'параметр, якого функція не читає',
    code: 'export function f(forgotten: number): number { return 2; }' },
  { name: 'exact-optional', error: 'TS2375', what: '«поля немає» і «поле порожнє» — різне',
    code: 'interface Row { note?: string }\nexport const row = (note: string | undefined): Row => { const made: Row = { note }; return made; };' },
  { name: 'index-access', error: 'TS4111', what: 'описка в назві поля книги',
    code: 'export const f = (row: Record<string, unknown>): unknown => row.titel;' },
  { name: 'implicit-return', error: 'TS7030', what: 'гілка, яка забула повернути відповідь',
    code: 'export function f(a: boolean) { if (a) return 1; }' },
  { name: 'fallthrough', error: 'TS7029', what: 'case без break провалюється в наступний',
    code: 'export function f(a: number): string { let s = ""; switch (a) { case 1: s = "one"; case 2: s += "two"; break; } return s; }' },
  { name: 'unreachable', error: 'TS7027', what: 'код, до якого ніколи не дійде',
    code: 'export function f(): number { return 1; console.log("never"); }' },
  { name: 'side-effect-import', error: 'TS2882', what: 'імпорт файла, якого немає',
    code: "import './no-such-file.css';\nexport {};" },
];

const read = (path: string): string => readFileSync(join(root, path), 'utf8');

/** Every source of one folder, without what is built or installed. */
function sources(folder: string): string[] {
  return readdirSync(join(root, folder), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.tsx?$/.test(e.name))
    .map((e) => relative(root, join(e.parentPath, e.name)).split('\\').join('/'))
    .filter((path) => !/(^|\/)(node_modules|dist)\//.test(path));
}

describe('F-193 · строгіші типи', () => {
  it('кожен прапорець справді ловить свою помилку', () => {
    const { compilerOptions } = JSON.parse(read('tsconfig.json')) as { compilerOptions: object };
    for (const sample of SAMPLES) writeFileSync(join(dir, `${sample.name}.ts`), sample.code);
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({
      compilerOptions: { ...compilerOptions, types: [] }, include: ['*.ts'],
    }));
    const tsc = join(root, 'node_modules', 'typescript', 'bin', 'tsc');
    const said = spawnSync(process.execPath, [tsc, '-p', dir, '--pretty', 'false'], { cwd: dir, encoding: 'utf8' }).stdout;
    for (const sample of SAMPLES) {
      const line = said.split('\n').find((l) => l.includes(`${sample.name}.ts(`)) ?? '';
      expect(line, `не впіймано: ${sample.what}\n${said}`).toContain(sample.error);
    }
  });

  it('ніхто не вимикає перевірку одним рядком', () => {
    const off = ['apps', 'packages', 'tests', 'tools'].flatMap(sources)
      .filter((path) => !path.endsWith('f193-strict-types.test.ts'))
      .filter((path) => /@ts-(ignore|nocheck|expect-error)\b/.test(read(path)));
    expect(off, `перевірку типів вимкнено: ${off.join(', ')}`).toEqual([]);
  });

  it('у застосунку немає `any` — типу, який погоджується з усім', () => {
    const found = ['apps', 'packages'].flatMap(sources).flatMap((path) =>
      read(path).split('\n').flatMap((line, i) =>
        // In code `any` follows a colon, a bracket, a comma or `as`; in prose it does not.
        /(:|<|,|\bas)\s*any\s*(\[|>|;|,|\)|=|$)/.test(line) && !/^\s*(\*|\/\/|\/\*)/.test(line) ? [`${path}:${String(i + 1)}`] : []));
    expect(found, `«any» у коді: ${found.join(', ')}`).toEqual([]);
  });
});
