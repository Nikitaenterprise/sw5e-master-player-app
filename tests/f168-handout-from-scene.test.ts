// Test for F-168. A handout given out from the scene the table is standing on.
//
// The owner's note after the first real game: "when the story is on the screen… I want a
// button beside it to hand out a handout (a picture, a piece of evidence) without
// switching between documents". The log of that evening counted 37 handouts, 18 of them
// pictures — the most frequent thing he did all night, and every one of them cost a trip
// to the top of the page, into a list of ALL the pictures of the folder, and a click that
// threw the thing over the scene he was reading from.
//
// So what is held here is the tie and the place: the part the table stands on knows its
// own handouts, the press that hands one over does not cover the text, and the scene is
// still in the markup afterwards. The ties are only the ones the owner can make himself —
// naming the picture in the text, or keeping it in a folder named after the part. A guess
// by number is NOT made and is held out by a test: his pictures are numbered in the order
// they are handed out, so "04" is not scene four's, and a wrong picture one press away is
// worse than no tie.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { HANDOUT_TEXT_MAX } from '@holotable/protocol';
import { start } from '../apps/server/src/index.js';
import { listStory, readStory } from '../apps/server/src/story.js';
import {
  StoryScene, handOver, handoutsOfPart, picturesOfPart, printoutsOf, storyParts, tooLong,
  type SceneHandout, type StoryFile, type StoryPart,
} from '../apps/web/src/Story.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');

/** The smallest real PNG: one pixel. Enough to be listed and served. */
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c636060600000000400012734270a0000000049454e44ae426082', 'hex');

const JOURNAL = 'ЧАС    ЖЕТОН\n03:28  4471\n03:33  4471';

/** The scene file: two parts, one naming its picture, one with a folder of its own. */
const SCENES = [
  '# Сесія 99',
  '',
  '## Сцена 1 — Брама',
  '',
  'Картина: нічна брама, два вогні.',
  '',
  'Роздаток: Картинки/01 - Брама.png — показати, коли підійдуть.',
  '',
  '### Д1 — ГРАФІК ЧЕРГУВАНЬ',
  '',
  '```',
  JOURNAL,
  '```',
  '',
  '## Сцена 4 — Бункер',
  '',
  'За дверима чекає Страж. Решта картинок сюди не стосується.',
  '',
].join('\n');

/** A folder shaped like the owner's: a scene file, a pictures folder, a scene folder. */
function folder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f168-'));
  writeFileSync(join(dir, 'Сесія 99 - сцени.md'), SCENES, 'utf8');
  mkdirSync(join(dir, 'Картинки'), { recursive: true });
  writeFileSync(join(dir, 'Картинки', '01 - Брама.png'), PNG);
  writeFileSync(join(dir, 'Картинки', '04 - Схема.png'), PNG);
  writeFileSync(join(dir, 'Картинки', 'Страж.png'), PNG);
  writeFileSync(join(dir, 'Картинки', '37 - Жетон.png'), PNG);
  mkdirSync(join(dir, 'Сцена 4 — Бункер'), { recursive: true });
  writeFileSync(join(dir, 'Сцена 4 — Бункер', 'план.png'), PNG);
  return dir;
}

/** The folder read the way the screen reads it: through the server, then cut into parts. */
function asTheScreenSees(dir: string): { parts: StoryPart[]; pictures: StoryFile[] } {
  const list = listStory(dir);
  const file = readStory(dir, 'Сесія 99 - сцени.md');
  expect('text' in file, 'файл сцен прочитався').toBe(true);
  return { parts: storyParts('text' in file ? file.text : ''), pictures: list.pictures };
}

const partNamed = (parts: StoryPart[], title: string): StoryPart => {
  const found = parts.find((p) => p.title === title);
  if (found === undefined) throw new Error(`у файлі немає частини «${title}»`);
  return found;
};

let server: Awaited<ReturnType<typeof start>> | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

describe('F-168 · роздаток із самої сцени', () => {
  it('у частини сюжету свої роздатки: названа картинка, тека частини, власний друк', () => {
    const { parts, pictures } = asTheScreenSees(folder());
    const first = handoutsOfPart(partNamed(parts, 'Сцена 1 — Брама'), pictures);
    // The printout of the part's own text comes first, under the heading above it.
    expect(first[0]?.kind).toBe('text');
    expect(first[0]?.title).toBe('Д1 — ГРАФІК ЧЕРГУВАНЬ');
    expect(first[0]?.kind === 'text' && first[0].value).toContain('03:28  4471');
    expect(first.filter((h) => h.kind === 'picture').map((h) => h.title)).toEqual(['01 - Брама']);

    const fourth = handoutsOfPart(partNamed(parts, 'Сцена 4 — Бункер'), pictures);
    expect(fourth.map((h) => h.title).sort()).toEqual(['Страж', 'план']);
    expect(fourth.find((h) => h.title === 'Страж')?.why).toBe('названа в тексті');
    expect(fourth.find((h) => h.title === 'план')?.why).toBe('з теки частини');
  });

  it('здогадки за номером немає: «04» не належить четвертій сцені', () => {
    const { parts, pictures } = asTheScreenSees(folder());
    for (const part of parts) {
      const mine = picturesOfPart(part, pictures).map((h) => h.title);
      expect(mine, `«04 - Схема» не мала потрапити в «${part.title}»`).not.toContain('04 - Схема');
      expect(mine, `«37 - Жетон» не мала потрапити в «${part.title}»`).not.toContain('37 - Жетон');
    }
  });

  it('друк без назви над ним зветься частиною, а незакритий блок не ковтає файл', () => {
    const plain = printoutsOf({ title: 'Сцена 2', text: '```\nсам по собі\n```' });
    expect(plain.map((h) => h.title)).toEqual(['Сцена 2']);
    expect(printoutsOf({ title: 'Сцена 2', text: '```\nнезакритий\n' })[0]?.kind === 'text').toBe(true);
    // Nothing fenced at all: nothing to hand over, and no empty row shown.
    expect(printoutsOf({ title: 'Сцена 2', text: 'просто текст' })).toEqual([]);
  });

  it('кнопка «На телефони» стоїть поруч зі сценою, і сцена лишається в розмітці', () => {
    const { parts, pictures } = asTheScreenSees(folder());
    const html = renderToStaticMarkup(createElement(StoryScene, {
      part: partNamed(parts, 'Сцена 1 — Брама'), pictures, to: [], send: () => undefined, show: () => undefined,
    }));
    expect(html).toContain('Роздатки цієї частини');
    expect(html).toContain('На телефони');
    // The scene itself is still here — the handouts stand beside it, not over it.
    expect(html).toContain('Картина: нічна брама');
    expect(html).toContain('Сцена 1 — Брама');
    // The rest of the folder is within reach too, but folded and under the part's own.
    expect(html).toContain('Решта картинок — 4');
    expect(html.indexOf('Роздатки цієї частини')).toBeGreaterThan(html.indexOf('Картина: нічна брама'));
  });

  it('надсилання не відкриває повноекранний режим', () => {
    const { parts, pictures } = asTheScreenSees(folder());
    const part = partNamed(parts, 'Сцена 1 — Брама');
    const html = renderToStaticMarkup(createElement(StoryScene, {
      part, pictures, to: [], send: () => undefined, show: () => undefined,
    }));
    // The television is a thing the GM asks for by its own button; sending is not it.
    expect(html, 'поруч зі сценою немає повноекранного шару').not.toContain('story-big');
    expect(html).toContain('На екран');

    const sent: { title: string; text: string; to: string[]; extra?: { mono?: boolean; picture?: string } }[] = [];
    const send = (title: string, text: string, to: string[], extra?: { mono?: boolean; picture?: string }): void => {
      sent.push({ title, text, to, ...(extra === undefined ? {} : { extra }) });
    };
    const mine = handoutsOfPart(part, pictures);
    const picture = mine.find((h) => h.kind === 'picture') as SceneHandout;
    const printout = mine.find((h) => h.kind === 'text') as SceneHandout;
    expect(handOver(picture, [], send)).toBe('Надіслано всім');
    expect(handOver(printout, ['sandra-vong'], send)).toBe('Надіслано: Сандра Вонг');
    expect(sent[0]?.extra?.picture).toBe('Картинки/01 - Брама.png');
    expect(sent[0]?.title).toBe('01 - Брама');
    expect(sent[1]?.text).toContain('03:28  4471');
    expect(sent[1]?.extra?.mono).toBe(true);
    expect(sent[1]?.to).toEqual(['sandra-vong']);
  });

  it('задовгий друк не надсилається, і сказано чому', () => {
    const long: SceneHandout = { key: 'pre0', kind: 'text', title: 'Д9', value: 'т'.repeat(HANDOUT_TEXT_MAX + 1), why: 'у тексті частини' };
    expect(tooLong(long)).toBe(true);
    expect(tooLong({ key: 'pre1', kind: 'text', title: 'Д8', value: JOURNAL, why: 'у тексті частини' })).toBe(false);
    const html = renderToStaticMarkup(createElement(StoryScene, {
      part: { title: 'Сцена 9', text: '```\n' + long.value + '\n```' }, send: () => undefined,
    }));
    expect(html).toContain('задовге для роздатки');
    expect(html).toContain('disabled');
  });

  it('живий сервер: частина бере картинку з теки власника, і та картинка віддається', async () => {
    const dir = folder();
    const scratch = mkdtempSync(join(tmpdir(), 'holotable-f168-run-'));
    server = await start(0, {
      eventsDir: scratch, charactersDir: CHARACTERS, repoDir: scratch,
      stateDir: join(root, 'state'), shipsDir: join(import.meta.dirname, 'fixtures', 'ships'),
      storyDir: dir,
    });
    const base = `http://127.0.0.1:${server.port}`;
    const list = (await (await fetch(`${base}/api/story`)).json()) as { pictures: StoryFile[]; files: StoryFile[] };
    const got = (await (await fetch(`${base}/api/story/file?name=${encodeURIComponent('Сесія 99 - сцени.md')}`)).json()) as { text: string };
    const mine = handoutsOfPart(partNamed(storyParts(got.text), 'Сцена 4 — Бункер'), list.pictures);
    const picture = mine.find((h) => h.kind === 'picture' && h.title === 'план');
    expect(picture !== undefined, 'частина знайшла картинку своєї теки').toBe(true);
    const path = picture !== undefined && picture.kind === 'picture' ? picture.path : '';
    expect(path).toBe('Сцена 4 — Бункер/план.png');
    const answer = await fetch(`${base}/api/story/picture?name=${encodeURIComponent(path)}`);
    expect(answer.status).toBe(200);
    expect(Buffer.from(await answer.arrayBuffer()).length).toBe(PNG.length);
  });
});
