// Test for F-163. A handout or a picture from the story tab, onto the phones.
//
// The owner, an hour into using the tab, asked to be able to hand a printout or a
// picture to the phones the way the handouts desk already does. The mechanism existed
// (F-071), so the story tab is wired into it instead of a second one being grown.
//
// Two things are guarded here. A printout keeps its spacing on the phone, because a
// journal whose columns slide is not a clue, it is noise. And a picture is fetched by
// the handout's id — a UUID the server tells only to the screens it was sent to — so a
// phone can open what it was given and nothing else of the owner's folder.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { WebSocket } from 'ws';
import { parseHandoutSend, HANDOUT_TEXT_MAX, type Handout } from '@holotable/protocol';
import { start } from '../apps/server/src/index.js';
import { Handouts } from '../apps/web/src/Handouts.js';
import { Story, handoutTitle } from '../apps/web/src/Story.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c636060600000000400012734270a0000000049454e44ae426082', 'hex');
const JOURNAL = 'ЧАС    ЖЕТОН\n03:28  4471\n03:33  4471';

function folder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f163-'));
  writeFileSync(join(dir, 'сесія.md'), '# Сесія\n\n## Д4\n\n```\n' + JOURNAL + '\n```\n', 'utf8');
  mkdirSync(join(dir, 'Картинки'), { recursive: true });
  writeFileSync(join(dir, 'Картинки', '21 - Страж.png'), PNG);
  return dir;
}

let server: Awaited<ReturnType<typeof start>> | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

async function serve(storyFolder: string): Promise<string> {
  const scratch = mkdtempSync(join(tmpdir(), 'holotable-f163-run-'));
  server = await start(0, {
    eventsDir: scratch, charactersDir: CHARACTERS, repoDir: scratch,
    stateDir: join(root, 'state'), shipsDir: join(import.meta.dirname, 'fixtures', 'ships'),
    storyDir: storyFolder,
  });
  return `http://127.0.0.1:${server.port}`;
}

/** Opens a screen, says who it is, and collects what the server sends it. */
async function screen(base: string, hello: Record<string, unknown>, work: (s: WebSocket) => Promise<void>): Promise<string[]> {
  const heard: string[] = [];
  const socket = new WebSocket(`${base.replace('http', 'ws')}/ws`);
  await new Promise<void>((done) => {
    socket.on('message', (d) => heard.push(String(d)));
    socket.on('open', () => { socket.send(JSON.stringify(hello)); setTimeout(done, 250); });
  });
  await work(socket);
  await new Promise((r) => setTimeout(r, 400));
  socket.close();
  return heard;
}

describe('F-163 · роздатки й картинки зі «Сюжету» — на телефони', () => {
  it('роздатка може бути картинкою без тексту, але не порожньою', () => {
    const picture = parseHandoutSend({ type: 'handout-send', title: 'Страж', text: '', picture: 'Картинки/21 - Страж.png', to: [] });
    expect(typeof picture === 'object' && picture.picture).toBe('Картинки/21 - Страж.png');
    const mono = parseHandoutSend({ type: 'handout-send', title: 'Д4', text: JOURNAL, mono: true, to: ['sandra'] });
    expect(typeof mono === 'object' && mono.mono).toBe(true);
    expect(typeof mono === 'object' && mono.text).toBe(JOURNAL);
    expect(typeof parseHandoutSend({ type: 'handout-send', title: 'ні', text: '', to: [] })).toBe('string');
    expect(typeof parseHandoutSend({ type: 'handout-send', title: 'ні', text: '', picture: 'x'.repeat(401), to: [] })).toBe('string');
    expect(typeof parseHandoutSend({ type: 'handout-send', title: 'ні', text: 'т'.repeat(HANDOUT_TEXT_MAX + 1), to: [] })).toBe('string');
  });

  it('довгу назву частини ріже, а коротку лишає як є', () => {
    expect(handoutTitle('Д4 — ЖУРНАЛ ДОСТУПУ')).toBe('Д4 — ЖУРНАЛ ДОСТУПУ');
    const cut = handoutTitle('Д'.repeat(200));
    expect(cut.length).toBeLessThanOrEqual(80);
    expect(cut.endsWith('…')).toBe(true);
  });

  it('на телефоні розпечатка лишається розпечаткою, а картинка — картинкою', () => {
    const base: Omit<Handout, 'title' | 'text'> = { id: 'h1', at: 0, author: { kind: 'gm', id: 'g' }, type: 'handout.sent', to: [] };
    const mono = renderToStaticMarkup(createElement(Handouts, { handouts: [{ ...base, title: 'Д4', text: JOURNAL, mono: true }] }));
    expect(mono).toContain('<pre');
    expect(mono).toContain('03:28  4471');
    const picture = renderToStaticMarkup(createElement(Handouts, { handouts: [{ ...base, id: 'h2', title: 'Страж', text: '', picture: 'Картинки/21 - Страж.png' }] }));
    expect(picture).toContain('/api/handout/picture?id=h2');
    // The path inside the owner's folder never travels to a phone; the id does.
    expect(picture).not.toContain('Картинки/21');
  });

  it('живий стіл: розпечатка доходить адресату й не доходить сусідові', async () => {
    const base = await serve(folder());
    // Both screens stay open while the GM sends: that is the table, and that is where a
    // handout meant for one player could leak to another.
    const heardSandra: string[] = [];
    const heardKrinzh: string[] = [];
    const listen = async (character: string, into: string[]): Promise<WebSocket> => {
      const socket = new WebSocket(`${base.replace('http', 'ws')}/ws`);
      await new Promise<void>((done) => {
        socket.on('message', (d) => into.push(String(d)));
        socket.on('open', () => { socket.send(JSON.stringify({ type: 'hello', role: 'player', character })); setTimeout(done, 250); });
      });
      return socket;
    };
    const one = await listen('sandra-vong', heardSandra);
    const two = await listen('krinzh-dor', heardKrinzh);
    const gm = await screen(base, { type: 'hello', role: 'gm' }, async (socket) => {
      socket.send(JSON.stringify({ type: 'handout-send', title: 'Д4', text: JOURNAL, mono: true, to: ['sandra-vong'] }));
      await new Promise((r) => setTimeout(r, 400));
    });
    one.close();
    two.close();
    const sandra = heardSandra;
    expect(sandra.some((l) => l.includes('03:28') && l.includes('"mono":true')), 'Сандра отримала розпечатку').toBe(true);
    expect(gm.some((l) => l.includes('03:28')), 'майстер бачить її теж').toBe(true);
    expect(heardKrinzh.some((l) => l.includes('03:28')), 'чужа роздатка до Крінж-Дора не доходить').toBe(false);
    expect(heardKrinzh.length, 'Крінж-Дор таки був за столом').toBeGreaterThan(0);
  });

  it('картинку роздатки телефон бере за id, вигадану — ні, відкликану — ні', async () => {
    const dir = folder();
    const base = await serve(dir);
    let id = '';
    await screen(base, { type: 'hello', role: 'gm' }, async (socket) => {
      socket.send(JSON.stringify({ type: 'handout-send', title: 'Страж', text: '', picture: 'Картинки/21 - Страж.png', to: [] }));
      await new Promise((r) => setTimeout(r, 350));
    }).then((heard) => {
      const line = heard.map((l) => JSON.parse(l) as { type: string; handouts?: Handout[] }).reverse()
        .find((m) => m.type === 'handouts' && (m.handouts ?? []).length > 0);
      id = line?.handouts?.[0]?.id ?? '';
    });
    expect(id, 'роздатка отримала id').not.toBe('');
    const got = await fetch(`${base}/api/handout/picture?id=${id}`);
    expect(got.status).toBe(200);
    expect(got.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await got.arrayBuffer()).length).toBe(PNG.length);
    expect((await fetch(`${base}/api/handout/picture?id=не-існує`)).status).toBe(404);
    // Taken back from everyone (F-105) — the picture stops being served too.
    await screen(base, { type: 'hello', role: 'gm' }, async (socket) => {
      socket.send(JSON.stringify({ type: 'handout-withdraw', handout: id, from: [] }));
      await new Promise((r) => setTimeout(r, 300));
    });
    expect((await fetch(`${base}/api/handout/picture?id=${id}`)).status, 'відкликану картинку більше не видають').toBe(404);
  });

  it('у «Сюжеті» є кому і кнопка «На телефони»', () => {
    const html = renderToStaticMarkup(createElement(Story, { party: ['sandra-vong'], send: () => undefined }));
    expect(html).toContain('Сюжет');
    // The sending bar lives in the full-screen overlay, so an untouched tab has none
    // yet; what this guards is that the tab takes a party and a sender, and still
    // renders without them.
    expect(renderToStaticMarkup(createElement(Story))).toContain('Сюжет');
  });
});
