// Test for F-188. Buttons in the story, and the lists that fill up with his own.
//
// What this guards, in the order it matters:
//  - a machine block is DATA, and the text around it stays text. The block must not reach
//    the phones as a printout, and must not even be offered as one: it holds the numbers
//    of a fight the players have not had yet;
//  - a broken row is NAMED, with its line, and the rest of the block still works. A typo
//    five minutes before a fight must not take the fight away;
//  - the button puts exactly those enemies in, with exactly those numbers — and nothing is
//    invented: a statblock with no armour class or no hit points is refused by name, the
//    way F-055 asks for rolled points instead of guessing them;
//  - the search lists say where every row came from: the bestiary, the story, the homebrew;
//  - not one byte of the story reaches a player or the event log until the GM presses, and
//    what a press writes is the creature he brought out — never a scene, never a secret;
//  - F-009: a press twice does not double the enemies, and a restart brings back the fight
//    with his own numbers, even though the story folder is not in the repository.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { WebSocket } from 'ws';
import {
  readStoryBlock, storyBlocksIn, storyEnemySlug, checkStoryStatblock, parseEnemiesAdd,
  type StorySource,
} from '@holotable/protocol';
import { start } from '../apps/server/src/index.js';
import { storySources } from '../apps/server/src/story.js';
import { printoutsOf, StoryScene, whoIs, rowMissing, rowText } from '../apps/web/src/Story.js';
import { ownEnemyHits, AddEnemies } from '../apps/web/src/App.js';
import { findThings } from '../apps/web/src/GiveItem.js';
import { Markdown } from '../apps/web/src/markdown.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');

/** The block as the owner would write it by hand, inside a scene of his own file. */
const SCENE = `## 4. ЗАСІДКА

Вони виходять з-за контейнерів. Таємне слово тут — ЖЕТОН-4471.

\`\`\`holotable
ворог: Вартовий складу ×2 — КБ 15, ХП 32, атака Віброклинок +5 (1d8+3)
ворог: gamorrean-guard ×3
предмет: Бакта-інʼєктор → Сандра
корабель: Перехоплювач — середній, тір 2 ×3
\`\`\`

\`\`\`
Це звичайний роздаток — журнал, який іде на телефони.
\`\`\`
`;

function folder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f188-'));
  writeFileSync(join(dir, 'Сесія 99.md'), `# Сесія 99\n\nвступ\n\n${SCENE}`, 'utf8');
  return dir;
}

let server: Awaited<ReturnType<typeof start>> | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

async function serve(storyFolder: string, events?: string): Promise<{ base: string; events: string }> {
  const scratch = events ?? mkdtempSync(join(tmpdir(), 'holotable-f188-run-'));
  server = await start(0, {
    eventsDir: scratch,
    charactersDir: CHARACTERS,
    repoDir: scratch,
    stateDir: join(root, 'state'),
    shipsDir: join(import.meta.dirname, 'fixtures', 'ships'),
    storyDir: storyFolder,
  });
  return { base: `http://127.0.0.1:${server.port}`, events: scratch };
}

/** A GM socket that collects what the server sends back. */
async function gm(base: string): Promise<{
  send: (message: unknown) => void;
  heard: string[];
  wait: (ms?: number) => Promise<void>;
  close: () => void;
}> {
  const heard: string[] = [];
  const socket = new WebSocket(`${base.replace('http', 'ws')}/ws`);
  await new Promise<void>((done) => {
    socket.on('open', () => {
      socket.send(JSON.stringify({ type: 'hello', role: 'gm' }));
      setTimeout(done, 200);
    });
    socket.on('message', (data) => heard.push(String(data)));
  });
  return {
    send: (message) => socket.send(JSON.stringify(message)),
    heard,
    wait: (ms = 250) => new Promise<void>((done) => setTimeout(done, ms)),
    close: () => socket.close(),
  };
}

const lastCombat = (heard: string[]): Record<string, unknown> | null => {
  for (let i = heard.length - 1; i >= 0; i -= 1) {
    const message = JSON.parse(heard[i] ?? '{}') as Record<string, unknown>;
    if (message['type'] === 'combat' && message['combat'] !== null) return message;
  }
  return null;
};

describe('F-188 · кнопки в сюжеті й список, що поповнюється', () => {
  it('блок читається як дані, а текст навколо лишається текстом', () => {
    const read = storyBlocksIn(SCENE);
    expect(read.problems, 'рядки власника читаються без скарг').toEqual([]);
    expect(read.rows).toHaveLength(4);
    expect(read.rows[0]).toEqual({
      kind: 'enemy', name: 'Вартовий складу', count: 2,
      own: { name: 'Вартовий складу', ac: 15, hp: 32, attacks: [{ name: 'Віброклинок', toHit: 5, text: '1d8+3' }] },
    });
    expect(read.rows[1]).toEqual({ kind: 'enemy', name: 'gamorrean-guard', count: 3 });
    expect(read.rows[2]).toEqual({ kind: 'item', name: 'Бакта-інʼєктор', count: 1, to: 'Сандра' });
    expect(read.rows[3]).toEqual({ kind: 'ship', name: 'Перехоплювач', size: 'Medium', tier: 2, count: 3 });
  });

  it('машинний блок не стає роздатком, а звичайний блок поруч — стає', () => {
    const printouts = printoutsOf({ title: '4. ЗАСІДКА', text: SCENE });
    expect(printouts, 'рівно один роздаток — той, що без позначки').toHaveLength(1);
    const texts = printouts.filter((one) => one.kind === 'text').map((one) => one.value);
    expect(texts[0]).toContain('звичайний роздаток');
    for (const value of texts) expect(value).not.toContain('КБ 15');
  });

  it('машинний блок не показується текстом — бо тап по ньому кинув би числа на екран', () => {
    const shown = renderToStaticMarkup(createElement(Markdown, { text: SCENE }));
    expect(shown, 'числа ворога не стоять у тексті сцени').not.toContain('КБ 15');
    expect(shown, 'звичайний роздаток лишився на місці').toContain('звичайний роздаток');
  });

  it('зламаний рядок названо словами, а решта блоку працює', () => {
    const read = readStoryBlock([
      'ворог: Страж — КБ 15, ХП 10',
      'хтозна: щось',
      'ворог:',
      'корабель: Безіменний',
      'предмет: Медпак ×2',
    ].join('\n'));
    expect(read.rows.map((r) => r.name)).toEqual(['Страж', 'Медпак']);
    expect(read.problems).toHaveLength(3);
    expect(read.problems[0]).toContain('рядок 2');
    expect(read.problems[0]).toContain('хтозна');
    expect(read.problems[1]).toContain('рядок 3');
    expect(read.problems[2]).toContain('тір');
    for (const problem of read.problems) expect(problem).toMatch(/[а-яіїєґ]/i);
  });

  it('кнопка «почати бій» ставить саме тих ворогів із тими числами', async () => {
    const { base } = await serve(folder());
    const socket = await gm(base);
    socket.send({ type: 'combat-start' });
    await socket.wait();
    socket.send({
      type: 'enemies-add', monster: 'Вартовий складу', count: 2,
      own: { name: 'Вартовий складу', ac: 15, hp: 32, attacks: [{ name: 'Віброклинок', toHit: 5, text: '1d8+3' }] },
    });
    await socket.wait();
    const state = lastCombat(socket.heard);
    const order = (state?.['combat'] as { order?: Record<string, unknown>[] })?.order ?? [];
    const mine = order.filter((f) => f['kind'] === 'enemy');
    expect(mine, 'двоє, бо ×2').toHaveLength(2);
    expect(mine[0]?.['name']).toBe('Вартовий складу 1');
    expect(mine[1]?.['name']).toBe('Вартовий складу 2');
    const info = mine[0]?.['enemy'] as { ac: number; maxHp: number; attacks: { name: string; toHit: number }[]; notes: { value: string }[] };
    expect(info.ac, 'КБ власника, не десять із книги').toBe(15);
    expect(info.maxHp, 'ХП власника, не середнє з книги').toBe(32);
    expect(info.attacks).toEqual([{ name: 'Віброклинок', toHit: 5, text: '1d8+3' }]);
    expect(info.notes.some((n) => n.value.includes('із сюжету')), 'панель каже, що числа не з книги').toBe(true);
    socket.close();
  });

  it('нічого не вигадується: статблок без КБ чи ХП відмовляють словами', async () => {
    const { base } = await serve(folder());
    const socket = await gm(base);
    socket.send({ type: 'combat-start' });
    await socket.wait();
    socket.send({ type: 'enemies-add', monster: 'Страж', count: 1, own: { name: 'Страж', hp: 10 } });
    await socket.wait();
    socket.send({ type: 'enemies-add', monster: 'Страж', count: 1, own: { name: 'Страж', ac: 15 } });
    await socket.wait();
    const refusals = socket.heard
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .filter((m) => m['type'] === 'refused')
      .map((m) => String(m['reason']));
    expect(refusals.some((r) => r.includes('КБ')), 'без КБ — відмова словами').toBe(true);
    expect(refusals.some((r) => r.includes('ХП')), 'без ХП — відмова словами').toBe(true);
    const state = lastCombat(socket.heard);
    const order = (state?.['combat'] as { order?: Record<string, unknown>[] })?.order ?? [];
    expect(order.filter((f) => f['kind'] === 'enemy'), 'жодного вигаданого ворога не стало').toHaveLength(0);
    socket.close();
  });

  it('«видати» кладе предмет тому, кому сказано', () => {
    const party = ['alister', 'krinzh-dor', 'sandra-vong'];
    expect(whoIs('Сандра', party)).toBe('sandra-vong');
    expect(whoIs('Сандра Вонг', party)).toBe('sandra-vong');
    expect(whoIs('sandra-vong', party)).toBe('sandra-vong');
    expect(whoIs('Хтось', party), 'чужого імені не вигадуємо').toBe(null);
    expect(rowMissing({ kind: 'item', name: 'Медпак', count: 1, to: 'Хтось' }, party))
      .toContain('такого персонажа за столом немає');
    expect(rowMissing({ kind: 'item', name: 'Медпак', count: 1, to: 'Сандра' }, party)).toBe(null);
  });

  it('у сцені видно кнопки з блоку, із числами власника', () => {
    const text = renderToStaticMarkup(createElement(StoryScene, {
      part: { title: '4. ЗАСІДКА', text: SCENE },
      party: ['sandra-vong'],
      doing: {
        fighting: false,
        startCombat: () => undefined,
        addEnemies: () => undefined,
        addShips: () => undefined,
        giveItem: () => undefined,
      },
    })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text).toContain('Із блоку сцени');
    expect(text).toContain('Вартовий складу ×2 — КБ 15, ХП 32');
    expect(text).toContain('Почати бій');
    expect(text).toContain('Видати');
    expect(rowText({ kind: 'enemy', name: 'gamorrean-guard', count: 3 })).toContain('з бестіарію');
  });

  it('не той бій: кнопку не ковтають мовчки, а кажуть чому (пастка F-167)', () => {
    const ship = { kind: 'ship', name: 'Перехоплювач', size: 'Medium', tier: 2, count: 1 } as const;
    const beast = { kind: 'enemy', name: 'Вартовий складу', count: 1, own: { name: 'Вартовий складу', ac: 15, hp: 32 } } as const;
    const doing = {
      fighting: true,
      space: false,
      startCombat: () => undefined,
      addEnemies: () => undefined,
      addShips: () => undefined,
      giveItem: () => undefined,
    };
    expect(rowMissing(ship, [], doing), 'корабель у наземний бій').toContain('наземний');
    expect(rowMissing(beast, [], doing), 'істота в наземний бій — можна').toBe(null);
    const inSpace = { ...doing, space: true };
    expect(rowMissing(ship, [], inSpace), 'корабель у космічний бій — можна').toBe(null);
    expect(rowMissing(beast, [], inSpace), 'істота в космічний бій').toContain('космічний');
    expect(rowMissing(ship, [], { ...doing, fighting: false }), 'бою немає — кнопка сама почне космічний').toBe(null);

    // And the screen shows the reason, not a dead button.
    const text = renderToStaticMarkup(createElement(StoryScene, {
      part: { title: '4. ЗАСІДКА', text: SCENE }, party: ['sandra-vong'], doing,
    })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text).toContain('іде наземний бій');
    expect(text).toContain('Додати в бій');
  });

  it('список пошуку містить і бестіарій, і сюжет, і хомбрю — і кожен рядок каже, звідки він', () => {
    const sources: StorySource[] = [
      { file: 'Сесія 99.md', row: { kind: 'enemy', name: 'Вартовий складу', count: 2, own: { name: 'Вартовий складу', ac: 15, hp: 32 } } },
      { file: 'Сесія 99.md', row: { kind: 'item', name: 'Бакта-інʼєктор', count: 1 } },
    ];
    const mine = ownEnemyHits(sources, 'вартовий');
    expect(mine).toHaveLength(1);
    expect(mine[0]?.from).toBe('сюжет');
    expect(mine[0]?.file).toBe('Сесія 99.md');
    expect(mine[0]?.line).toContain('КБ 15');
    expect(mine[0]?.own?.hp).toBe(32);
    expect(ownEnemyHits(sources, 'guard'), 'чужого не підсовуємо').toEqual([]);

    const things = findThings('бакта', { 'Бакта-пластир': { note: '', consumable: true, effects: [] } }, [], (x) => x, sources);
    expect(things.map((t) => t.from)).toContain('із сюжету');
    expect(things.find((t) => t.name === 'Бакта-інʼєктор')?.file).toBe('Сесія 99.md');
    expect(things.find((t) => t.name === 'Бакта-пластир')?.from).toBe('хомбрю');

    const shown = renderToStaticMarkup(createElement(AddEnemies, { add: () => undefined, initialOwn: sources }));
    expect(shown).toContain('свій зі сюжету');
  });

  it('сервер збирає статблоки з теки власника — і каже, з якого файла', () => {
    const { sources, problems } = storySources(folder());
    expect(problems).toEqual([]);
    const names = sources.map((s) => s.row.name);
    expect(names).toContain('Вартовий складу');
    expect(names).toContain('Перехоплювач');
    for (const one of sources) expect(one.file).toBe('Сесія 99.md');
  });

  it('статблок зі сокета перевіряється, як усе інше', () => {
    expect(checkStoryStatblock({ name: '' })).toContain('імʼя');
    expect(checkStoryStatblock({ name: 'Страж', ac: 0 })).toContain('КБ');
    expect(checkStoryStatblock({ name: 'Страж', attacks: 'ні' })).toContain('список');
    expect(checkStoryStatblock({ name: 'Страж', attacks: [{ name: 'Клинок' }] })).toContain('влучання');
    expect(checkStoryStatblock({ name: ' Страж ', ac: 15, hp: 9 })).toEqual({ name: 'Страж', ac: 15, hp: 9 });
    expect(parseEnemiesAdd({ type: 'enemies-add', monster: 'Страж', count: 1, own: { name: '' } })).toContain('імʼя');
    expect(storyEnemySlug('Вартовий складу'), 'різні імена — різні id').not.toBe(storyEnemySlug('Вартовий брами'));
  });

  it('живий стіл: гравцеві не йде жодного байта сюжету, а в журнал іде лише натиснуте', async () => {
    const dir = folder();
    const { base, events } = await serve(dir);
    const heard: string[] = [];
    const player = new WebSocket(`${base.replace('http', 'ws')}/ws`);
    await new Promise<void>((done) => {
      player.on('open', () => {
        player.send(JSON.stringify({ type: 'hello', role: 'player', character: 'sandra-vong' }));
        setTimeout(done, 300);
      });
      player.on('message', (data) => heard.push(String(data)));
    });
    const socket = await gm(base);
    socket.send({ type: 'combat-start' });
    await socket.wait();
    socket.send({ type: 'enemies-add', monster: 'Вартовий складу', count: 1, own: { name: 'Вартовий складу', ac: 15, hp: 32 } });
    await socket.wait(350);
    expect(heard.length, 'гравець таки підключився').toBeGreaterThan(0);
    for (const line of heard) {
      expect(line, 'таємне слово сцени нікуди не поїхало').not.toContain('ЖЕТОН-4471');
      expect(line, 'числа ворога гравцеві не йдуть (F-055)').not.toContain('"ac":15');
      expect(line, 'корабель, якого майстер не виводив, гравцеві не йде').not.toContain('Перехоплювач');
    }
    player.close();
    socket.close();
    const log = readdirSync(events).filter((f) => f.endsWith('.jsonl'))
      .map((f) => readFileSync(join(events, f), 'utf8')).join('');
    expect(log, 'натиснутий ворог у журналі є — інакше бій не пережив би перезапуск').toContain('Вартовий складу');
    expect(log, 'текст сцени в журнал не їде').not.toContain('ЖЕТОН-4471');
    expect(log, 'назва сцени в журнал не їде').not.toContain('ЗАСІДКА');
    expect(log, 'ненатиснуте з блоку в журнал не їде').not.toContain('Перехоплювач');
    expect(log, 'ненатиснуте з блоку в журнал не їде').not.toContain('gamorrean-guard');
  });

  it('F-009: двічі натиснуто — вороги не задвоюються, і перезапуск повертає числа власника', async () => {
    const dir = folder();
    const first = await serve(dir);
    const socket = await gm(first.base);
    const own = { name: 'Вартовий складу', ac: 15, hp: 32 };
    socket.send({ type: 'combat-start' });
    await socket.wait();
    socket.send({ type: 'enemies-add', monster: 'Вартовий складу', count: 2, own });
    socket.send({ type: 'enemies-add', monster: 'Вартовий складу', count: 2, own });
    await socket.wait(400);
    const order = ((lastCombat(socket.heard)?.['combat'] as { order?: Record<string, unknown>[] })?.order ?? [])
      .filter((f) => f['kind'] === 'enemy');
    expect(order, 'два натискання — четверо, і кожен свій').toHaveLength(4);
    expect(new Set(order.map((f) => f['name'])).size, 'жодного однакового імені').toBe(4);
    socket.close();
    await server?.close();
    server = null;

    // The story folder is not in the repository and he edits it between sessions: the
    // fight must come back from the log alone.
    writeFileSync(join(dir, 'Сесія 99.md'), '# Сесія 99\n\nтут уже нічого немає\n', 'utf8');
    const again = await serve(dir, first.events);
    const back = await gm(again.base);
    await back.wait(300);
    const after = ((lastCombat(back.heard)?.['combat'] as { order?: Record<string, unknown>[] })?.order ?? [])
      .filter((f) => f['kind'] === 'enemy');
    expect(after, 'після перезапуску ті самі четверо').toHaveLength(4);
    const info = after[0]?.['enemy'] as { ac: number; maxHp: number };
    expect(info.ac, 'КБ власника пережив перезапуск, хоч файла вже немає').toBe(15);
    expect(info.maxHp).toBe(32);
    back.close();
  });
});
