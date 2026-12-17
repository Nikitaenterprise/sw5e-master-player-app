// Test for F-034. The guard for the language rule.
//
// Code is written in English; documents, the interface and the .bat launchers stay
// Ukrainian. The rule existed before and was still broken: identifiers, file names
// and CSS classes were all Ukrainian. A rule nobody enforces is a wish, so this test
// enforces it mechanically and fails in Ukrainian, which is what the owner reads.
//
// What is allowed to stay Cyrillic inside code: text shown to people (strings and
// JSX), proper nouns (character names), and references to real Ukrainian file names
// such as ЗАПУСТИТИ.bat or docs/ПРОЦЕС.md.
import { describe, it, expect, afterAll } from 'vitest';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, extname } from 'node:path';
// TypeScript 7 is written in Go: its parser answers through the compiler process, and the
// comment helpers work on the text.
//
// These entries were under "typescript/unstable/..." in 7.0 and moved out of it in 7.1
// (F-186) — the API graduated. That move is exactly why the version is pinned with a tilde
// and why this file is the first thing to look at when TypeScript is raised: when the
// paths went missing, the compiler reported three TS2307 errors and this guard did not run
// AT ALL — "no tests" — so the language rule would have stopped being checked in silence.
import { API } from 'typescript/sync';
import { getLeadingCommentRanges, getTrailingCommentRanges } from 'typescript/ast/scanner';
import { isIdentifier } from 'typescript/ast/is';

const root = join(import.meta.dirname, '..');
const CODE_DIRS = ['apps', 'packages', 'tests', 'tools'];
const CYRILLIC = /[Ѐ-ӿ]/;

/** Names that may appear in Cyrillic inside code: people and ships of the campaign. */
const PROPER_NOUNS = [
  'Алістер', 'Анам', 'Мелех', 'Крінж', 'Дор', 'Нигра', 'Сандра', 'Вонг',
  'Мандрівна', 'Зоря', 'Холотейбл',
];

/** A reference to a real file whose name is Ukrainian, e.g. docs/ПРОЦЕС.md. */
const FILE_REFERENCE = /[\p{L}\d_-]+\.(bat|command|md|json|jsonl|ts|tsx|mjs|css|html|gz|pdf)/gu;

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry === '.cache') continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const files = CODE_DIRS.flatMap((d) => walk(join(root, d)));
const sources = files.filter((f) => ['.ts', '.tsx', '.mjs'].includes(extname(f)));

/** A parsed file as the compiler gives it: its text and its tree. */
interface Parsed { text: string; root: TreeNode }
interface TreeNode { pos: number; end: number; forEachChild(visit: (node: TreeNode) => void): void }

/**
 * Parses files with the real TypeScript parser, all in one program: every source of the
 * repository, the inline scripts of the HTML pages and the test's own samples (written to
 * a scratch folder). The program is a throwaway tsconfig that lists exactly these files,
 * so a file outside the main tsconfig (an .mjs tool) is read the same way.
 */
const scratch = mkdtempSync(join(tmpdir(), 'holotable-f034-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));
function parse(paths: string[]): Map<string, Parsed> {
  writeFileSync(join(scratch, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { allowJs: true, jsx: 'preserve', noEmit: true, skipLibCheck: true, types: [], noResolve: true },
    files: paths,
  }));
  const api = new API({ cwd: scratch });
  try {
    // createSnapshot in 7.1: updateSnapshot went private with the same move that took
    // these entries out of "unstable" (F-186). The parameters are the same.
    const project = api.createSnapshot({ openProjects: [join(scratch, 'tsconfig.json')] }).getProjects()[0];
    const out = new Map<string, Parsed>();
    for (const path of paths) {
      const file = project?.program.getSourceFile(path) as unknown as (TreeNode & { text: string }) | undefined;
      if (file !== undefined) out.set(path, { text: file.text, root: file });
    }
    return out;
  } finally {
    api.close();
  }
}

/** A sample of code, put in the scratch folder so the parser can read it. */
let samples = 0;
function sampleFile(code: string, ext: string): string {
  const path = join(scratch, `sample-${String(samples++)}${ext}`);
  writeFileSync(path, code);
  return path;
}

/**
 * Every comment in a file, wherever it sits.
 *
 * The first version of this walked the scanner and quietly lost almost everything
 * except the file header, so Ukrainian comments inside function bodies sailed through
 * for several features. The parser knows where every comment is attached, so ask it.
 */
function commentRanges({ text, root: tree }: Parsed): { pos: number; end: number }[] {
  const seen = new Map<number, { pos: number; end: number }>();
  const add = (ranges: readonly { pos: number; end: number }[] | undefined): void => {
    for (const range of ranges ?? []) seen.set(range.pos, range);
  };
  const visit = (node: TreeNode): void => {
    const leading = getLeadingCommentRanges(text, node.pos);
    add(leading);
    add(getTrailingCommentRanges(text, node.end));
    // A comment alone inside braces — an empty block, `{/* … */}` in JSX — belongs to no
    // node; it sits right after the brace the node starts with, so look there as well.
    const start = (leading?.at(-1)?.end ?? node.pos) + (/^\s*/.exec(text.slice(leading?.at(-1)?.end ?? node.pos))?.[0].length ?? 0);
    if (text[start] === '{') {
      // On the brace's own line a comment counts as trailing, on the next lines as leading.
      add(getTrailingCommentRanges(text, start + 1));
      add(getLeadingCommentRanges(text, start + 1));
    }
    node.forEachChild(visit);
  };
  visit(tree);
  // The very end of the file is attached to nothing, so look there too.
  add(getLeadingCommentRanges(text, tree.end));
  return [...seen.values()].sort((a, b) => a.pos - b.pos);
}

/** Every identifier written in Cyrillic, with the line it is on. */
function cyrillicIdentifiers({ text, root: tree }: Parsed): { name: string; line: number }[] {
  const out: { name: string; line: number }[] = [];
  const visit = (node: TreeNode): void => {
    if (isIdentifier(node as never) && CYRILLIC.test((node as unknown as { text: string }).text)) {
      const name = (node as unknown as { text: string }).text;
      out.push({ name, line: text.slice(0, node.end - name.length).split('\n').length });
    }
    node.forEachChild(visit);
  };
  visit(tree);
  return out;
}

const parsed = parse(sources);

function stripAllowed(text: string): string {
  let rest = text.replace(FILE_REFERENCE, ' ');
  for (const noun of PROPER_NOUNS) rest = rest.split(noun).join(' ');
  return rest;
}

describe('F-034 · код англійською', () => {
  it('жодне імʼя файла коду не містить кирилиці', () => {
    const bad = files.filter((f) => CYRILLIC.test(relative(root, f))).map((f) => relative(root, f));
    expect(bad, `імена файлів коду мусять бути англійськими: ${bad.join(', ')}`).toEqual([]);
  });

  it('жоден ідентифікатор у коді не містить кирилиці', () => {
    expect(parsed.size, 'парсер прочитав кожен файл коду').toBe(sources.length);
    const bad: string[] = [];
    for (const file of sources) {
      for (const { name, line } of cyrillicIdentifiers(parsed.get(file) as Parsed)) bad.push(`${relative(root, file)}:${String(line)} — ${name}`);
    }
    expect(bad, `імена змінних, функцій і типів мусять бути англійськими:\n${bad.join('\n')}`)
      .toEqual([]);
  });

  it('коментарі англійською, крім власних назв та імен файлів', () => {
    const bad: string[] = [];
    for (const file of sources) {
      const source = parsed.get(file) as Parsed;
      const text = source.text;
      for (const { pos, end } of commentRanges(source)) {
        const comment = text.slice(pos, end);
        if (!CYRILLIC.test(stripAllowed(comment))) continue;
        const line = text.slice(0, pos).split('\n').length;
        bad.push(`${relative(root, file)}:${line} — ${comment.split('\n')[0]?.trim() ?? ''}`);
      }
    }
    expect(bad, `коментарі мусять бути англійськими:\n${bad.join('\n')}`).toEqual([]);
  });

  it('сторож справді бачить коментар усередині функції', () => {
    // The first guard did not see this: it walked the scanner and quietly lost almost
    // everything but the file header. A test that checks nothing is worse than no test at
    // all — it reassures.
    const sample = [
      'export function a(): void {',
      '  if (true) {',
      '    // це український коментар усередині двох блоків',
      '    return;',
      '  }',
      '}',
    ].join('\n');
    const path = sampleFile(sample, '.ts');
    const found = commentRanges(parse([path]).get(path) as Parsed).map(({ pos, end }) => sample.slice(pos, end));
    expect(found.some((c) => CYRILLIC.test(c)), 'коментар у вкладеному блоці мусить знайтись')
      .toBe(true);
  });

  it('сторож бачить коментар у порожніх дужках JSX і після регулярного виразу', () => {
    // Both escaped the guard on TypeScript 6 too: a comment alone in `{/* … */}` is
    // attached to no node, and a regex or a template with quotes in it must not swallow
    // the comment that follows.
    const sample = [
      "export const pattern = /'\\/\\/[\"`]/g;",
      "export const line = (x: number): string => `a ${String(x)} '// b`;",
      'export function Probe(): JSX.Element {',
      '  // перший український коментар',
      '  return (',
      '    <p title="don\'t // not a comment">',
      "      Текст з апострофом don't і http://адреса",
      '      {/* другий український коментар */}',
      '    </p>',
      '  );',
      '}',
    ].join('\n');
    const path = sampleFile(sample, '.tsx');
    const found = commentRanges(parse([path]).get(path) as Parsed).map(({ pos, end }) => sample.slice(pos, end));
    expect(found).toEqual(['// перший український коментар', '/* другий український коментар */']);
  });

  it('вбудований JavaScript у HTML теж англійською', () => {
    const blocks: { page: string; path: string }[] = [];
    for (const file of files.filter((f) => extname(f) === '.html')) {
      const html = readFileSync(file, 'utf8');
      for (const block of html.match(/<script>([\s\S]*?)<\/script>/g) ?? []) {
        blocks.push({ page: file, path: sampleFile(block.replace(/<\/?script>/g, ''), '.js') });
      }
    }
    const read = parse(blocks.map((b) => b.path));
    const bad: string[] = [];
    for (const { page, path } of blocks) {
      for (const { name } of cyrillicIdentifiers(read.get(path) as Parsed)) bad.push(`${relative(root, page)} — ${name}`);
    }
    expect(bad, `імена у вбудованому скрипті мусять бути англійськими:\n${bad.join('\n')}`)
      .toEqual([]);
  });

  /**
   * The guard guarding itself (F-186). Everything above says "nothing is broken", and a
   * check that says that is also what a check says when it has stopped looking — which is
   * exactly what nearly happened when TypeScript moved its parser entries and this file
   * quietly reported "no tests". So: break the rule on purpose and make sure it is seen.
   */
  it('сторож справді ловить кирилицю — навмисно зламаним кодом', () => {
    const codeWithName = sampleFile('const таємниця = 1;\nexport { таємниця };\n', '.ts');
    const names = cyrillicIdentifiers(parse([codeWithName]).get(codeWithName) as Parsed).map((x) => x.name);
    expect(names, 'кириличне імʼя мусить бути знайдене').toContain('таємниця');

    const codeWithComment = sampleFile('// це коментар українською\nexport const ok = 1;\n', '.ts');
    const read = parse([codeWithComment]).get(codeWithComment) as Parsed;
    const comments = commentRanges(read).map(({ pos, end }) => read.text.slice(pos, end));
    expect(comments.some((c) => CYRILLIC.test(stripAllowed(c))), 'кириличний коментар мусить бути знайдений').toBe(true);

    // And the two things that are allowed to stay Cyrillic are still allowed: a character's
    // name and a real Ukrainian file name.
    const allowed = sampleFile('// Алістер reads docs/ПРОЦЕС.md before a commit.\nexport const fine = 1;\n', '.ts');
    const allowedRead = parse([allowed]).get(allowed) as Parsed;
    const allowedComments = commentRanges(allowedRead).map(({ pos, end }) => allowedRead.text.slice(pos, end));
    expect(allowedComments.length, 'коментар прочитано').toBe(1);
    expect(CYRILLIC.test(stripAllowed(allowedComments[0] as string)), 'імʼя персонажа й назва файла дозволені').toBe(false);
  });

  it('CSS-класи та id англійською', () => {
    const bad: string[] = [];
    for (const file of files.filter((f) => ['.css', '.html'].includes(extname(f)))) {
      const text = readFileSync(file, 'utf8');
      for (const re of [/\.[\p{L}][\p{L}\d_-]*/gu, /\bid="[^"]*"/gu, /--[\p{L}][\p{L}\d_-]*/gu]) {
        for (const hit of text.match(re) ?? []) {
          if (CYRILLIC.test(hit) && !FILE_REFERENCE.test(hit)) {
            bad.push(`${relative(root, file)} — ${hit}`);
          }
          FILE_REFERENCE.lastIndex = 0;
        }
      }
    }
    expect(bad, `класи, id та CSS-змінні мусять бути англійськими:\n${bad.join('\n')}`).toEqual([]);
  });
});
