// Test for F-145. The headings' face, and the two things that can silently break it.
//
// The feature sat blocked for weeks on "the owner must supply a .ttf, the AI environment
// can only reach package registries". That turned out to be wrong — GitHub is reachable —
// but the download was never the real obstacle. The alphabet was: every fan face of the
// Star Wars logo is Latin only, and the one Cyrillic edit of Star Jedi lists 47 languages
// WITHOUT Ukrainian. A face that cannot spell "Крінж-Дор" is not a candidate.
//
// So this test holds the two things that would break the sheet without anyone noticing:
//
//  1. THE FONT REALLY HAS THE LETTERS. The test opens the shipped file and reads its cmap.
//     A font swapped for a prettier one that lacks the four Ukrainian-only letters would
//     otherwise show nothing on screen but a fallback — the browser never warns about a
//     missing glyph, it quietly substitutes one from another family.
//  2. THE DIGITS STAY OUT OF ITS RANGE. In this face four of the digits are shaped like
//     Cyrillic letters, so a droid's name and a session number came out as words. The
//     unicode-range stops at the letters so every digit falls through to Exo 2. Widen that
//     range by one careless edit and the sheet starts lying about numbers.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const FONTS = join(root, 'apps', 'web', 'public', 'fonts');
const FONT = join(FONTS, 'bukvotron.ttf');
/** CSS with its comments taken out: a rule is what it declares, not what it explains. */
const withoutComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');

const style = withoutComments(readFileSync(join(root, 'apps', 'web', 'src', 'style.css'), 'utf8'));
const paper = withoutComments(readFileSync(join(root, 'apps', 'web', 'src', 'paper.css'), 'utf8'));

/**
 * Every character the font can set, read from its cmap. No library: a format 4 subtable is
 * four arrays and a loop, and a dependency that compiles nothing is still a dependency
 * (ADR 0004). Reading the real file is the whole point — anything else trusts the name.
 */
function charactersOf(file: string): Set<number> {
  const font = readFileSync(file);
  const out = new Set<number>();
  const tables = font.readUInt16BE(4);
  let cmapAt = -1;
  for (let i = 0; i < tables; i += 1) {
    const at = 12 + i * 16;
    if (font.subarray(at, at + 4).toString('latin1') === 'cmap') cmapAt = font.readUInt32BE(at + 8);
  }
  if (cmapAt < 0) throw new Error('у шрифті немає таблиці cmap');
  const subtables = font.readUInt16BE(cmapAt + 2);
  for (let i = 0; i < subtables; i += 1) {
    const head = cmapAt + 4 + i * 8;
    const start = cmapAt + font.readUInt32BE(head + 4);
    if (font.readUInt16BE(start) !== 4) continue;
    const segments = font.readUInt16BE(start + 6) / 2;
    const endAt = start + 14;
    const startAt = endAt + segments * 2 + 2;
    for (let s = 0; s < segments; s += 1) {
      const last = font.readUInt16BE(endAt + s * 2);
      const first = font.readUInt16BE(startAt + s * 2);
      if (first === 0xFFFF) continue;
      for (let c = first; c <= last && c !== 0xFFFF; c += 1) out.add(c);
    }
  }
  return out;
}

/** The whole Ukrainian alphabet, both cases — what the sheets actually have to set. */
const UKRAINIAN = 'АБВГҐДЕЄЖЗИІЇЙКЛМНОПРСТУФХЦЧШЩЬЮЯабвгґдеєжзиіїйклмнопрстуфхцчшщьюя';

/** The `unicode-range` of one @font-face, by family name. */
function rangeOf(css: string, family: string): string {
  const block = new RegExp(`@font-face\\s*\\{[^}]*font-family:\\s*"${family}"[^}]*\\}`).exec(css);
  if (block === null) throw new Error(`у style.css немає @font-face для «${family}»`);
  return /unicode-range:\s*([^;]+);/.exec(block[0])?.[1] ?? '';
}

/** Whether a code point falls inside a CSS unicode-range list. */
function inRange(range: string, code: number): boolean {
  return range.split(',').some((part) => {
    const span = /U\+([0-9A-F]+)(?:-([0-9A-F]+))?/i.exec(part.trim());
    if (span?.[1] === undefined) return false;
    const from = Number.parseInt(span[1], 16);
    const to = span[2] === undefined ? from : Number.parseInt(span[2], 16);
    return code >= from && code <= to;
  });
}

describe('F-145 · шрифт заголовків', () => {
  it('файл шрифта лежить у репозиторії разом зі своєю ліцензією', () => {
    expect(existsSync(FONT), 'apps/web/public/fonts/bukvotron.ttf').toBe(true);
    // OFL 1.1 requires the licence to travel with the font, as Exo 2's does beside it.
    const license = join(FONTS, 'bukvotron-OFL.txt');
    expect(existsSync(license), 'ліцензія мусить лежати поруч зі шрифтом').toBe(true);
    expect(readFileSync(license, 'utf8')).toContain('SIL OPEN FONT LICENSE Version 1.1');
    expect(readFileSync(FONT).subarray(0, 4).readUInt32BE(0), 'це справжній TrueType').toBe(0x00010000);
  });

  it('шрифт справді має всю українську абетку — прочитано з самого файла', () => {
    const can = charactersOf(FONT);
    const missing = Array.from(UKRAINIAN).filter((c) => !can.has(c.codePointAt(0) ?? 0));
    expect(missing, `у шрифті немає: ${missing.join('')}`).toEqual([]);
    // The apostrophe the sheets really use, and the hryvnia sign the paper may show.
    expect(can.has(0x02BC), 'апостроф ʼ (U+02BC), яким набрано «імʼя»').toBe(true);
    expect(can.has(0x20B4), 'знак гривні ₴').toBe(true);
    expect(can.has(0x2116), 'знак №').toBe(true);
    for (const latin of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
      expect(can.has(latin.codePointAt(0) ?? 0), `латинська ${latin}`).toBe(true);
    }
  });

  it('ЦИФРИ навмисно поза діапазоном: 1 2 3 4 тут читаються як І Z З Ч', () => {
    const range = rangeOf(style, 'Bukvotron');
    for (const digit of '0123456789') {
      const code = digit.codePointAt(0) ?? 0;
      expect(
        inRange(range, code),
        `цифра ${digit} мусить лишатись за Exo 2: у Bukvotron «НИГРА 4» читається як «НИГРА Ч»`,
      ).toBe(false);
    }
    // And the letters must be in it, or the whole thing does nothing.
    for (const letter of 'АҐІЇЄЯ') expect(inRange(range, letter.codePointAt(0) ?? 0), letter).toBe(true);
    expect(inRange(range, 0x02BC), 'апостроф у діапазоні').toBe(true);
    // The font HAS digits; the range is what keeps them off the page.
    expect(charactersOf(FONT).has(0x34), 'цифри у файлі є — їх стримує саме діапазон').toBe(true);
  });

  it('заголовки екрана й паперу беруть його, а Exo 2 лишається позаду', () => {
    const screen = /--f-head:\s*([^;]+);/.exec(style)?.[1] ?? '';
    expect(screen).toContain('"Bukvotron"');
    expect(screen.indexOf('Bukvotron'), 'Bukvotron попереду Exo 2').toBeLessThan(screen.indexOf('Exo 2'));
    const onPaper = /--paper-head:\s*([^;]+);/.exec(paper)?.[1] ?? '';
    expect(onPaper).toContain('"Bukvotron"');
    expect(onPaper.indexOf('Bukvotron')).toBeLessThan(onPaper.indexOf('Exo 2'));
    // The character's name, which is what the owner asked for first.
    expect(/\.paper-name > span \{[^}]*font-family: var\(--paper-head\)/.test(paper), 'імʼя персонажа').toBe(true);
  });

  it('назви розділів на папері лишаються Exo 2 — інакше аркуш іде на другу сторінку', () => {
    // Measured, not felt: Bukvotron sets 24-26% wider, and seven of the twelve section
    // headings already fill most of their column. The sheet stands at 296.1mm of the 296mm
    // a page may hold (F-030), so one wrapped heading spills it. The guard is here so a
    // later hand does not "finish the job" and break the page without measuring again.
    expect(/\.paper h2 \{[^}]*font-family: "Exo 2"/.test(paper), 'назви розділів — Exo 2').toBe(true);
    expect(/\.paper h2 \{[^}]*--paper-head/.test(paper), 'і не беруть Bukvotron').toBe(false);
  });

  it('сервер називає шрифт шрифтом, а не потоком байтів', () => {
    // Served as application/octet-stream it still works in every browser we tried, but a
    // file whose type is a shrug is the kind of thing that breaks on the one machine that
    // matters — the owner's, five minutes before a game.
    const server = readFileSync(join(root, 'apps', 'server', 'src', 'index.ts'), 'utf8');
    const types = /const TYPES: Record<string, string> = \{([\s\S]*?)\};/.exec(server)?.[1] ?? '';
    expect(types, 'у TYPES мусить бути .ttf').toContain("'.ttf': 'font/ttf'");
  });

  it('папір не читає екранних токенів — нове правило теж', () => {
    // paper.css has its own tokens on purpose; screen styles leaked onto paper twice.
    const paperHead = /--paper-head:\s*([^;]+);/.exec(paper)?.[1] ?? '';
    expect(paperHead).not.toContain('--f-head');
    expect(paperHead).not.toContain('var(--');
  });
});
