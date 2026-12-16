// Test for F-173. All eighteen skills on screen, and the two levels of proficiency
// told apart by a word.
//
// Why this exists. The player's note after the first real game was two complaints in
// one: "I want to see all my skills (a tab of their own would do)" and "the skills I am
// proficient in are not marked in any way, so I cannot tell whether I am allowed to help
// another player with a check".
//
// Reading the code found both, and found the second one worse than reported. The skills
// were there — all eighteen, with the right modifiers — but inside a <details> with no
// `open`, folded on every page load, at the very bottom of the sheet tab, under the hit
// dice. And the markup said `class="prof"` for Nigra's Stealth (Proficient) and the same
// `class="prof"` for his Technology (Expertise), with bold text as the only visible
// signal. Bold says nothing, and it said the same thing for both levels.
//
// So this test holds three things the owner can see: the eighteen rows need no press,
// the two levels carry different words, and the panel says what the marks mean.
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { HELP_BRIEF_KEY, HELP_RULE, type CharacterState, type SheetSummary } from '../packages/protocol/src/index.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { helpSentence } from '../apps/server/src/reference.js';
import { SKILLS } from '../packages/engine/src/skills.js';
import { EMPTY, type Snapshot } from '../apps/web/src/connection.js';
import { PhoneScreen, SkillsPanel } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const FROZEN = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const summaries = computeSummaries(root, FROZEN);
const PARTY = ['alister', 'anam-melekh', 'krinzh-dor', 'nigra-4', 'sandra-vong'] as const;

const sheetOf = (slug: string): SheetSummary => {
  const found = summaries[slug];
  if (found === undefined) throw new Error(`немає обчисленого листа ${slug}`);
  return found;
};

/** The player's sheet tab as the server sends it: the whole screen, not one panel. */
function sheetTab(slug: string): string {
  const characters: Record<string, CharacterState> = {};
  const sheets: Record<string, SheetSummary> = {};
  for (const who of PARTY) {
    characters[who] = {};
    sheets[who] = sheetOf(who);
  }
  const snapshot: Snapshot = { ...EMPTY, characters, sheets };
  return renderToStaticMarkup(createElement(PhoneScreen, {
    character: slug, snapshot, controls: { current: null }, initialView: 'sheet',
  } as Parameters<typeof PhoneScreen>[0]));
}

const textOf = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

/** One skill's row, with its tags, so the mark beside the name can be read. */
function row(html: string, skill: string): string {
  const found = html.split('<li').find((part) => part.includes(`>${skill}<`));
  if (found === undefined) throw new Error(`у розмітці немає рядка навички ${skill}`);
  return found.split('</li>')[0] ?? '';
}

describe('F-173 · навички: видно, і видно, чим володієш', () => {
  it('усі вісімнадцять навичок на листі — без жодного натискання', () => {
    for (const slug of PARTY) {
      const html = sheetTab(slug);
      const text = textOf(html);
      const missing = SKILLS.filter((skill) => !text.includes(skill));
      expect(missing, `${slug}: на листі немає навичок ${missing.join(', ')}`).toEqual([]);
      // Folded is how they were lost at the table: the panel must not be a <details>.
      const at = html.indexOf('Навички');
      expect(at, `${slug}: панелі навичок немає в розмітці`).toBeGreaterThan(-1);
      const panel = html.slice(at - 400, at + 400);
      expect(panel, `${slug}: навички знову згорнуті в <details>`).not.toContain('<details');
      expect(panel, `${slug}: навички знову згорнуті в <summary>`).not.toContain('<summary');
    }
  });

  it('навички стоять зверху — вище зброї та «Мого стану», а не під кубиками', () => {
    const text = textOf(sheetTab('nigra-4'));
    const skills = text.indexOf('Навички');
    expect(skills, 'панель навичок на листі').toBeGreaterThan(-1);
    expect(skills, 'навички вище «Мого стану»').toBeLessThan(text.indexOf('Мій стан'));
    expect(text.indexOf('Характеристики'), 'характеристики лишились першими').toBeLessThan(skills);
  });

  it('володіння й експертиза позначені різними словами, а не однаковим жирним', () => {
    const nigra = sheetOf('nigra-4');
    const stealth = nigra.skills.find((k) => k.name === 'Stealth');
    const technology = nigra.skills.find((k) => k.name === 'Technology');
    expect(stealth?.proficiency, 'у Нигри Stealth — володіння').toBe('Proficient');
    expect(technology?.proficiency, 'у Нигри Technology — експертиза').toBe('Expertise');

    const html = renderToStaticMarkup(createElement(SkillsPanel, { sheet: nigra }));
    const proficient = row(html, 'Stealth');
    const expert = row(html, 'Technology');
    expect(proficient, 'володіння названо словом').toContain('володію');
    expect(expert, 'експертизу названо словом').toContain('експертиза');
    expect(proficient, 'володіння — не експертиза').not.toContain('експертиза');
    expect(expert, 'експертиза — не просто володіння').not.toContain('>володію<');
    // A skill he has neither in gets no mark at all, so the mark means something.
    const plain = nigra.skills.find((k) => k.proficiency === 'none');
    expect(plain, 'у Нигри є навичка без володіння').toBeDefined();
    if (plain !== undefined) {
      expect(row(html, plain.name), `${plain.name} без володіння — без позначки`).not.toContain('skill-mark');
    }
  });

  it('панель каже, що ці слова дають за столом, і веде в книгу', () => {
    const text = textOf(renderToStaticMarkup(createElement(SkillsPanel, { sheet: sheetOf('alister') })));
    expect(text, 'підпис про бонус володіння').toContain('бонус володіння вже в числі');
    expect(text, 'підпис про подвоєння').toContain('подвоєний');
    expect(text, 'відповідь на «чи можу я допомогти»').toContain('Допомогти іншому');
    const html = renderToStaticMarkup(createElement(SkillsPanel, { sheet: sheetOf('alister') }));
    expect(html, 'посилання в розділ книги про спільну роботу').toContain(HELP_RULE.anchor);
  });

  it('речення про допомогу — з книги, а не з голови', () => {
    const sentence = helpSentence(loadCompendium({ root }));
    expect(sentence, 'книга каже, коли можна допомагати').not.toBeNull();
    expect(sentence ?? '', 'це саме те речення').toMatch(/can only provide help/i);
    expect(HELP_BRIEF_KEY, 'ключ підказки не плутається з термінами').toBe('rule.help');
  });
});
