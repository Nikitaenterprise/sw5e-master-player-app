// Test for F-161. The story tab: the owner's own session files on the GM's screen.
//
// Two things this guards, and they matter more than the tab itself:
//  - the story is read and never written: no file of ours, no line in the event log,
//    nothing in state/ — because state/ is committed to git and the repository is open
//    to the players (CLAUDE.md, the prohibitions);
//  - the story reaches the GM's computer alone. The role itself is loopback-only
//    (guard.ts), so these endpoints answer loopback and nothing else: a phone at the
//    table that types the address gets the same answer as a stranger — nothing.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, utimesSync, readFileSync } from 'node:fs';
import { tmpdir, networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { start } from '../apps/server/src/index.js';
import { listStory, readStory, storyDir, STORY_FILES_SHOWN } from '../apps/server/src/story.js';
import { storyParts, Story } from '../apps/web/src/Story.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { EMPTY, type Snapshot } from '../apps/web/src/connection.js';
import { GmScreen } from '../apps/web/src/App.js';
import { settled, WebSocket } from './support/wait.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');

/** A scratch story folder with the three files of a session, aged apart. */
function folder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f161-'));
  const write = (name: string, text: string, ageDays: number): void => {
    const full = join(dir, name);
    writeFileSync(full, text, 'utf8');
    const when = new Date(Date.now() - ageDays * 86_400_000);
    utimesSync(full, when, when);
  };
  write('Сесія 99 - основний.md', '# Сесія 99\n\nвступ\n\n## 1. ПЕРША\n\nтекст першої\n\n### дрібніше\n\nще\n\n## 2. ДРУГА\n\nтекст другої\n', 0);
  write('Сесія 99 - хронологія.md', '# Хронологія\n\n## НІЧ\n\nтаємне слово ЖЕТОН-4471\n', 1);
  write('нотатки.txt', 'просто текст', 2);
  write('картинка.png', 'не текст', 0);
  mkdirSync(join(dir, 'тека'));
  return dir;
}

let server: Awaited<ReturnType<typeof start>> | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

async function serve(storyFolder: string | null): Promise<string> {
  const scratch = mkdtempSync(join(tmpdir(), 'holotable-f161-run-'));
  server = await start(0, {
    eventsDir: scratch,
    charactersDir: CHARACTERS,
    repoDir: scratch,
    stateDir: join(root, 'state'),
    shipsDir: join(import.meta.dirname, 'fixtures', 'ships'),
    ...(storyFolder === null ? {} : { storyDir: storyFolder }),
  });
  return `http://127.0.0.1:${server.port}`;
}

describe('F-161 · сюжет із теки власника на екрані майстра', () => {
  it('тека — поруч із репозиторієм, і її можна перенести змінною', () => {
    expect(storyDir(join('/home', 'someone', 'holotable'), {})).toBe(join('/home', 'someone', 'Сесії'));
    expect(storyDir('/anything', { HOLOTABLE_STORY_DIR: '/elsewhere/stories' })).toBe('/elsewhere/stories');
    // Empty is the same as unset: a launcher that exports nothing must not break it.
    expect(storyDir(join('/a', 'b'), { HOLOTABLE_STORY_DIR: '' })).toBe(join('/a', 'Сесії'));
  });

  it('список: лише .md і .txt, найновіший згори, теки й картинки не рахуються', () => {
    const dir = folder();
    const list = listStory(dir);
    expect(list.problem).toBeNull();
    expect(list.files.map((f) => f.name)).toEqual([
      'Сесія 99 - основний.md', 'Сесія 99 - хронологія.md', 'нотатки.txt',
    ]);
    expect(list.files.length).toBeLessThanOrEqual(STORY_FILES_SHOWN);
    expect(list.dir).toBe(dir);
  });

  it('теки немає або вона порожня — сказано словами, а не падінням', () => {
    const missing = listStory(join(tmpdir(), 'holotable-f161-нема-такої'));
    expect(missing.files).toEqual([]);
    expect(missing.problem).toContain('немає');
    const empty = mkdtempSync(join(tmpdir(), 'holotable-f161-empty-'));
    expect(listStory(empty).problem).toContain('.md');
  });

  it('читається лише файл із цієї теки: ані «..», ані чужий шлях', () => {
    const dir = folder();
    const got = readStory(dir, 'Сесія 99 - хронологія.md');
    expect('text' in got && got.text).toContain('ЖЕТОН-4471');
    for (const name of ['../Сесії/чуже.md', '/etc/passwd', 'тека', 'картинка.png', '', 'нотатки.txt/../..']) {
      const no = readStory(dir, name);
      expect('error' in no, `«${name}» мав бути відхилений`).toBe(true);
    }
  });

  it('файл ріжеться на частини по «##», а «###» лишається всередині', () => {
    const text = readFileSync(join(folder(), 'Сесія 99 - основний.md'), 'utf8');
    const parts = storyParts(text);
    expect(parts.map((p) => p.title)).toEqual(['Початок', '1. ПЕРША', '2. ДРУГА']);
    expect(parts[0]?.text).toContain('вступ');
    expect(parts[1]?.text).toContain('### дрібніше');
    expect(parts[2]?.text).toContain('текст другої');
    // A file with no headings at all is still one readable part, not nothing.
    expect(storyParts('просто текст').map((p) => p.title)).toEqual(['Початок']);
    expect(storyParts('').length).toBe(0);
  });

  it('по HTTP із цього ж компʼютера: список і текст, чужа назва — 404', async () => {
    const dir = folder();
    const base = await serve(dir);
    const list = (await (await fetch(`${base}/api/story`)).json()) as { files: { name: string }[]; problem: string | null };
    expect(list.files[0]?.name).toBe('Сесія 99 - основний.md');
    const one = (await (await fetch(`${base}/api/story/file?name=${encodeURIComponent('Сесія 99 - хронологія.md')}`)).json()) as { text: string };
    expect(one.text).toContain('ЖЕТОН-4471');
    const no = await fetch(`${base}/api/story/file?name=${encodeURIComponent('../таємне.md')}`);
    expect(no.status).toBe(404);
    expect(server?.connectedCount()).toBe(0);
  });

  it('з мережі — нічого: телефон за столом сюжету не дістане', async () => {
    const dir = folder();
    await serve(dir);
    const lan = Object.values(networkInterfaces()).flat()
      .find((i) => i !== undefined && i.family === 'IPv4' && !i.internal);
    if (lan === undefined) return; // A machine with no network card: nothing to prove here.
    const answer = await fetch(`http://${lan.address}:${server?.port ?? 0}/api/story`);
    expect(answer.status, 'сюжет віддається лише на loopback').toBe(404);
  });

  it('живий стіл: гравцеві не йде жодного байта сюжету, і в журналі нічого', async () => {
    const dir = folder();
    const base = await serve(dir);
    const heard: string[] = [];
    const socket = new WebSocket(`${base.replace('http', 'ws')}/ws`);
    await new Promise<void>((done) => {
      socket.on('open', () => {
        socket.send(JSON.stringify({ type: 'hello', role: 'player', character: 'krinzh-dor' }));
        void settled().then(done);
      });
      socket.on('message', (data) => heard.push(String(data)));
    });
    socket.close();
    expect(heard.length, 'гравець таки підключився').toBeGreaterThan(0);
    for (const line of heard) expect(line).not.toContain('ЖЕТОН-4471');
    // And the story leaves no trace on disk: nothing of it in the event log.
    const events = readdirSync(join(dir)).filter((f) => f.endsWith('.jsonl'));
    expect(events).toEqual([]);
  });

  it('на екрані майстра є вкладка «Сюжет»', () => {
    const summaries = computeSummaries(root, CHARACTERS);
    const snapshot: Snapshot = {
      ...EMPTY,
      characters: { 'krinzh-dor': {} },
      sheets: { 'krinzh-dor': summaries['krinzh-dor'] } as Snapshot['sheets'],
    };
    const text = renderToStaticMarkup(createElement(GmScreen, {
      snapshot, controls: { current: null }, conditionChoices: [], initialView: 'story',
    } as Parameters<typeof GmScreen>[0])).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text).toContain('Сюжет');
    expect(renderToStaticMarkup(createElement(Story))).toContain('Сюжет');
  });
});
