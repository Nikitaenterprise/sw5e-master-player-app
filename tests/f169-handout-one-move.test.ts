// Test for F-169. A handout in one move, not four.
//
// The owner's note: "far too much mouse travel to pick the handout, pick who it goes to,
// press send, close the handout. I drag the mouse all over the screen". The path was two
// full diagonals of the screen for every one of the 37 handouts of that evening: the list
// at the top, the tick boxes pinned bottom-left, the send button bottom-right, the close
// button top-right.
//
// F-168 took the full-screen layer out of the way for the part's own handouts. What is
// held here is the rest of it: who gets it is chosen in the SAME panel as the button and
// stays chosen between handouts, every other picture of the folder also sends in one
// press, and the television closes with a key instead of a corner of the screen.
import { describe, it, expect } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { listStory, readStory } from '../apps/server/src/story.js';
import {
  StoryScene, ToChoice, closesBig, handOver, handoutsOfPart, storyParts, toAfterToggle,
  type SceneHandout, type StoryFile, type StoryPart,
} from '../apps/web/src/Story.js';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c636060600000000400012734270a0000000049454e44ae426082', 'hex');
const PARTY = ['krinzh-dor', 'sandra-vong', 'nigra-4'];

const SCENES = [
  '# Сесія 99',
  '',
  '## Сцена 1 — Брама',
  '',
  'Картинка сцени: Картинки/01 - Брама.png',
  '',
  '```',
  'ЧАС    ЖЕТОН',
  '03:28  4471',
  '```',
  '',
].join('\n');

/** A folder like the owner's: one scene with its own handout, four loose pictures. */
function folder(): { parts: StoryPart[]; pictures: StoryFile[] } {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f169-'));
  writeFileSync(join(dir, 'Сесія 99 - сцени.md'), SCENES, 'utf8');
  mkdirSync(join(dir, 'Картинки'), { recursive: true });
  for (const one of ['01 - Брама.png', '02 - Бункер.png', '03 - Схема.png', '04 - Жетон.png', '05 - Страж.png']) {
    writeFileSync(join(dir, 'Картинки', one), PNG);
  }
  const file = readStory(dir, 'Сесія 99 - сцени.md');
  expect('text' in file, 'файл сцен прочитався').toBe(true);
  return { parts: storyParts('text' in file ? file.text : ''), pictures: listStory(dir).pictures };
}

/** The part the table stands on, by its name — not by its number in the file. */
function partNamed(parts: StoryPart[], title: string): StoryPart {
  const found = parts.find((one) => one.title === title);
  if (found === undefined) throw new Error(`у файлі немає частини «${title}»`);
  return found;
}

/** The scene panel as the GM sees it, with the party and a way to change who gets it. */
function panelOf(over: Record<string, unknown> = {}): string {
  const { parts, pictures } = folder();
  const html = renderToStaticMarkup(createElement(StoryScene, {
    part: partNamed(parts, 'Сцена 1 — Брама'), pictures, party: PARTY, to: [], changeTo: () => undefined,
    send: () => undefined, show: () => undefined, ...over,
  }));
  return html.slice(html.indexOf('<aside'));
}

describe('F-169 · роздаток одним рухом, а не чотирма', () => {
  it('«кому» стоїть у тій самій панелі, що й кнопка надсилання', () => {
    const panel = panelOf();
    expect(panel).toContain('Кому');
    // The chips and the button are inside one block — no diagonal across the screen.
    for (const who of ['усім', 'Крінж-Дор', 'Сандра', 'Нигра']) {
      expect(panel, `чипа «${who}» немає`).toContain(who);
    }
    expect(panel).toContain('На телефони');
    expect(panel.indexOf('story-to')).toBeLessThan(panel.indexOf('story-send'));
    // And the full-screen layer is not part of any of it.
    expect(panel, 'надсилання доступне без повноекранного режиму').not.toContain('story-big');
  });

  it('позначене «кому» видно на чипах, і воно не скидається саме', () => {
    const chosen = panelOf({ to: ['sandra-vong'] });
    const chips = chosen.slice(chosen.indexOf('story-to'), chosen.indexOf('</div>', chosen.indexOf('story-to')));
    expect(chips).toContain('aria-pressed="true"');
    // The "everyone" chip is the pressed one only when nobody is picked.
    const all = panelOf();
    const allChips = all.slice(all.indexOf('story-to'), all.indexOf('</div>', all.indexOf('story-to')));
    expect([...allChips.matchAll(/aria-pressed="true"/g)].length).toBe(1);
    expect([...chips.matchAll(/aria-pressed="true"/g)].length).toBe(1);
  });

  it('вибір «кому» перемикається й лишається між роздатками', () => {
    let to: string[] = [];
    to = toAfterToggle(to, 'sandra-vong');
    expect(to).toEqual(['sandra-vong']);
    to = toAfterToggle(to, 'nigra-4');
    expect(to).toEqual(['sandra-vong', 'nigra-4']);
    to = toAfterToggle(to, 'sandra-vong');
    expect(to, 'друге натискання знімає').toEqual(['nigra-4']);

    // Five handouts in a row: the list is the same after each, nothing to tick again.
    const { parts, pictures } = folder();
    const sent: string[][] = [];
    const send = (_t: string, _x: string, who: string[]): void => { sent.push(who); };
    const mine = handoutsOfPart(partNamed(parts, 'Сцена 1 — Брама'), pictures);
    const one = mine.find((h) => h.kind === 'picture') as SceneHandout;
    const kept = ['nigra-4'];
    for (let i = 0; i < 5; i += 1) handOver(one, kept, send);
    expect(sent).toEqual([['nigra-4'], ['nigra-4'], ['nigra-4'], ['nigra-4'], ['nigra-4']]);
    expect(kept, 'надсилання не чіпає вибір').toEqual(['nigra-4']);
  });

  it('решта картинок теж іде одним натисканням, без телевізора', () => {
    const panel = panelOf();
    const rest = panel.slice(panel.indexOf('<details'));
    expect(rest).toContain('Решта картинок — 4');
    // One send button per picture, beside the thumbnail that throws it on the screen.
    expect([...rest.matchAll(/story-send/g)].length, 'кнопка в кожної картинки').toBe(4);
    expect([...rest.matchAll(/story-thumb-show/g)].length).toBe(4);
  });

  it('те, що вже пішло, підписане біля самої картинки', () => {
    const panel = panelOf({ handed: { at: 'Картинки/03 - Схема.png', text: 'Надіслано всім' } });
    expect(panel).toContain('Надіслано всім');
    expect(panel.indexOf('Надіслано всім')).toBeGreaterThan(panel.indexOf('03 - Схема'));
  });

  it('телевізор закривається клавішею', () => {
    expect(closesBig('Escape')).toBe(true);
    expect(closesBig('Esc'), 'старі браузери шлють саме це').toBe(true);
    expect(closesBig('Enter')).toBe(false);
    expect(closesBig('a')).toBe(false);
  });

  it('чипи самі по собі: «усім» скидає, імʼя перемикає', () => {
    const picked: string[][] = [];
    const html = renderToStaticMarkup(createElement(ToChoice, {
      party: PARTY, to: ['sandra-vong'], change: (to: string[]) => picked.push(to),
    }));
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="Кому йде роздаток"');
    expect(toAfterToggle(['sandra-vong'], 'krinzh-dor')).toEqual(['sandra-vong', 'krinzh-dor']);
    expect(picked, 'сам рендер нічого не вибирає').toEqual([]);
  });
});
