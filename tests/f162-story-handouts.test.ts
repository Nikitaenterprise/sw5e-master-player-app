// Test for F-162. The handouts and the pictures inside the story tab.
//
// What the owner saw first: his own handout file is almost entirely fenced blocks —
// journals, plans, schemes — and the tab showed them as flowing text with the spacing
// gone, so a plan of the garrison became nonsense. Pictures were not shown at all,
// because the folder was read one level deep and only for text.
//
// The rules of F-161 still hold here and are checked again: a picture is served to
// this computer alone, and only a picture the folder itself listed.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir, networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { start } from '../apps/server/src/index.js';
import { findPicture, listStory } from '../apps/server/src/story.js';
import { pictureTitle } from '../apps/web/src/Story.js';
import { Markdown } from '../apps/web/src/markdown.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');

/** The smallest real PNG: one pixel. Enough to be served and measured. */
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c636060600000000400012734270a0000000049454e44ae426082', 'hex');

/** A folder shaped like the owner's: files on top, a session folder with pictures under it. */
function folder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f162-'));
  writeFileSync(join(dir, 'Сесія 99 - роздатки.md'), [
    '# Роздатки', '', '## Д1 — ГРАФІК', '', '```',
    'ЧАС    ТОЧКА  ЖЕТОН',
    '03:28  Г      4471',
    '```', '', 'звичайний рядок', '',
  ].join('\n'), 'utf8');
  mkdirSync(join(dir, 'Сесія99', 'Картинки'), { recursive: true });
  writeFileSync(join(dir, 'Сесія99', 'Картинки', '01 - Брама.png'), PNG);
  writeFileSync(join(dir, 'Сесія99', 'Картинки', '02 - Бункер.webp'), PNG);
  writeFileSync(join(dir, 'Сесія99', 'Картинки', 'нотатка.md'), '# теж читається\n', 'utf8');
  writeFileSync(join(dir, 'Сесія99', 'не картинка.zip'), 'ні');
  mkdirSync(join(dir, '.сховане'));
  writeFileSync(join(dir, '.сховане', 'таємне.png'), PNG);
  mkdirSync(join(dir, 'a', 'b', 'c', 'd'), { recursive: true });
  writeFileSync(join(dir, 'a', 'b', 'c', 'd', 'глибоко.png'), PNG);
  return dir;
}

let server: Awaited<ReturnType<typeof start>> | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

async function serve(storyFolder: string): Promise<string> {
  const scratch = mkdtempSync(join(tmpdir(), 'holotable-f162-run-'));
  server = await start(0, {
    eventsDir: scratch,
    charactersDir: CHARACTERS,
    repoDir: scratch,
    stateDir: join(root, 'state'),
    shipsDir: join(import.meta.dirname, 'fixtures', 'ships'),
    storyDir: storyFolder,
  });
  return `http://127.0.0.1:${server.port}`;
}

describe('F-162 · роздатки й картинки у вкладці «Сюжет»', () => {
  it('тека читається вглиб: картинки з підтеки знайдені, приховане й надто глибоке — ні', () => {
    const list = listStory(folder());
    expect(list.pictures.map((p) => p.name)).toEqual([
      'Сесія99/Картинки/01 - Брама.png', 'Сесія99/Картинки/02 - Бункер.webp',
    ]);
    // Text in a session's own subfolder is found too, and the archive is not.
    expect(list.files.map((f) => f.name).sort()).toEqual(['Сесія 99 - роздатки.md', 'Сесія99/Картинки/нотатка.md']);
    expect(list.problem).toBeNull();
  });

  it('картинка береться лише зі списку, і тип — за розширенням', () => {
    const dir = folder();
    const one = findPicture(dir, 'Сесія99/Картинки/01 - Брама.png');
    expect('type' in one && one.type).toBe('image/png');
    expect('size' in one && one.size).toBe(PNG.length);
    expect(('type' in (findPicture(dir, 'Сесія99/Картинки/02 - Бункер.webp') as { type: string })) && (findPicture(dir, 'Сесія99/Картинки/02 - Бункер.webp') as { type: string }).type).toBe('image/webp');
    for (const name of ['../чуже.png', '/etc/hosts', 'Сесія99/не картинка.zip', '.сховане/таємне.png', 'a/b/c/d/глибоко.png', '']) {
      expect('error' in findPicture(dir, name), `«${name}» мав бути відхилений`).toBe(true);
    }
  });

  it('блок у трьох лапках стає розпечаткою: пробіли на місці', () => {
    const html = renderToStaticMarkup(createElement(Markdown, { text: '## Д1\n\n```\nЧАС    ЖЕТОН\n03:28  4471\n```\n\nдалі текст\n' }));
    expect(html).toContain('<pre');
    expect(html).toContain('ЧАС    ЖЕТОН');
    expect(html).toContain('03:28  4471');
    // The text after the block is still its own paragraph, not swallowed by it.
    expect(html).toContain('<p>далі текст</p>');
    // And a block that was never closed still shows, instead of eating the file.
    expect(renderToStaticMarkup(createElement(Markdown, { text: '```\nсам по собі\n' }))).toContain('сам по собі');
  });

  it('по HTTP: картинка віддається з типом і байтами, чужа назва — 404', async () => {
    const base = await serve(folder());
    const answer = await fetch(`${base}/api/story/picture?name=${encodeURIComponent('Сесія99/Картинки/01 - Брама.png')}`);
    expect(answer.status).toBe(200);
    expect(answer.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await answer.arrayBuffer()).length).toBe(PNG.length);
    const list = (await (await fetch(`${base}/api/story`)).json()) as { pictures: { name: string }[] };
    expect(list.pictures.length).toBe(2);
    expect((await fetch(`${base}/api/story/picture?name=${encodeURIComponent('../чуже.png')}`)).status).toBe(404);
  });

  it('із мережі картинку теж не віддають', async () => {
    await serve(folder());
    const lan = Object.values(networkInterfaces()).flat()
      .find((i) => i !== undefined && i.family === 'IPv4' && !i.internal);
    if (lan === undefined) return;
    const answer = await fetch(`http://${lan.address}:${server?.port ?? 0}/api/story/picture?name=${encodeURIComponent('Сесія99/Картинки/01 - Брама.png')}`);
    expect(answer.status, 'картинка сюжету — лише на loopback').toBe(404);
  });

  it('назва картинки на екрані — без теки й без розширення', () => {
    expect(pictureTitle('Сесія99/Картинки/01 - Брама.png')).toBe('01 - Брама');
    expect(pictureTitle('проста.webp')).toBe('проста');
  });
});
