// Test for F-175. Conditions on the phone come from the book's list, not from memory.
//
// The owner's note was one line: it is not clear what to do with the conditions next to
// inspiration. Reading the screen found why.
//
// On the phone, conditions were a FREE TEXT FIELD with "add a condition" under it. The
// player could not know what was allowed in there, and any typo made a condition the
// books have never heard of — and both the hint and the effect line look their text up
// BY THAT NAME, so for an invented one they said nothing at all. Worse, the condition
// itself was a button that took it off, and nothing said so: the only way to find out
// was to lose a condition by tapping it.
//
// The GM's screen had the same job done right from the start (`Conditions`): a select
// from the book's list, the name as a link into the reference, a × of its own. The one
// thing the phone could not do was get the list — the glossary index is sent to the GM
// alone — so the server now sends the short list of condition names to every screen.
import { describe, it, expect, afterEach } from 'vitest';
import WebSocket from 'ws';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { termKey, type CharacterState, type FromServer, type SheetSummary } from '../packages/protocol/src/index.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { start, type Server } from '../apps/server/src/index.js';
import { EMPTY, type Snapshot } from '../apps/web/src/connection.js';
import { Managed, PhoneScreen, conditionsOf } from '../apps/web/src/App.js';
import { BriefContext } from '../apps/web/src/terms.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const summaries = computeSummaries(root, CHARACTERS);
const PARTY = ['alister', 'anam-melekh', 'krinzh-dor', 'nigra-4', 'sandra-vong'] as const;

/** A handful of the book's conditions, as the server sends them: English names. */
const BOOK = ['Blinded', 'Charmed', 'Frightened', 'Prone', 'Stunned'];

/** The sheet tab of a player whose phone was told the book's list. */
function sheetTab(state: CharacterState, names: string[] = BOOK): string {
  const characters: Record<string, CharacterState> = {};
  const sheets: Record<string, SheetSummary> = {};
  for (const who of PARTY) {
    characters[who] = who === 'krinzh-dor' ? state : {};
    const found = summaries[who];
    if (found !== undefined) sheets[who] = found;
  }
  const snapshot: Snapshot = { ...EMPTY, characters, sheets, conditionNames: names };
  return renderToStaticMarkup(createElement(PhoneScreen, {
    character: 'krinzh-dor', snapshot, controls: { current: null }, initialView: 'sheet',
  } as Parameters<typeof PhoneScreen>[0]));
}

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

describe('F-175 · умови на телефоні — зі списку книги, а не з голови', () => {
  it('на телефоні список книги, а не поле вільного тексту', () => {
    const html = sheetTab({});
    expect(html, 'поля «нова умова» більше немає').not.toContain('Нова умова');
    expect(html, 'список умов на екрані').toContain('Накласти умову');
    expect(html, 'підпис каже, звідки список').toContain('зі списку книги');
    for (const condition of BOOK) {
      expect(html, `у списку немає «${condition}»`).toContain(`value="${condition}"`);
    }
  });

  it('умову знімає окремий хрестик, а не натискання на назву', () => {
    const html = sheetTab({ conditions: ['Prone'] });
    // The name is a link into the reference, not a button that loses the condition.
    expect(html, 'назва веде в довідник').toContain('term=condition&amp;name=Prone');
    expect(html, 'окрема кнопка зняття').toContain('Зняти «Prone»');
    const chip = html.slice(html.indexOf('Prone') - 400, html.indexOf('Зняти «Prone»') + 200);
    expect(chip, 'хрестик — це кнопка').toContain('×');
  });

  it('поруч написано, що умова дає — рядком із книги', () => {
    // The book's own line for the condition travels with the term briefs (F-051), the
    // same ones the GM's screen shows; the phone just never used them here.
    const effect = 'Прикутий до землі: атаки по тобі зблизька з перевагою.';
    const html = renderToStaticMarkup(createElement(
      BriefContext.Provider,
      { value: { [termKey('condition', 'Prone')]: effect } },
      createElement(Managed, {
        state: { conditions: ['Prone'] }, sendChange: () => undefined, choices: BOOK,
      }),
    ));
    expect(html, 'опис умови на екрані').toContain(effect);
    expect(html, 'і підказка «?» знає те саме').toContain(`title="${effect}"`);
    // In the same block: the book's list to put the next one on, and no typing field.
    expect(html, 'список книги поруч із описом').toContain('Накласти умову');
    expect(html, 'поля вільного тексту тут немає').not.toContain('Нова умова');
  });

  it('уже накладену умову вдруге не пропонують, а вписану руками все одно можна зняти', () => {
    const html = sheetTab({ conditions: ['Prone', 'Вигадана умова'] });
    const options = [...html.matchAll(/value="([^"]+)"/g)].map((m) => m[1]);
    expect(options, 'накладеної умови в списку немає').not.toContain('Prone');
    expect(options, 'решта лишилась').toContain('Frightened');
    // Whatever was typed in before this feature is still on the sheet, and still removable.
    expect(html, 'стару вписану умову видно').toContain('Вигадана умова');
    expect(html, 'і її можна зняти').toContain('Зняти «Вигадана умова»');
  });

  it('без списку (поки сервер його не прислав) телефон не пропонує нічого вигадувати', () => {
    const html = sheetTab({}, []);
    expect(html, 'порожній список — без селекта').not.toContain('Накласти умову');
    expect(html, 'і без поля вільного тексту').not.toContain('Нова умова');
  });

  it('той самий список, що в майстра: одна функція на два екрани', () => {
    const rows = [
      { key: 'condition.prone', kind: 'condition' as const, english: 'Prone', onSheets: true },
      { key: 'condition.exhaustion', kind: 'condition' as const, english: 'Exhaustion', onSheets: true },
      { key: 'power.shock', kind: 'power' as const, english: 'Shock', onSheets: true },
    ];
    // Exhaustion has levels of its own (F-056) and is not offered as a condition.
    expect(conditionsOf(rows)).toEqual(['Prone']);
  });

  it('живий стіл: сервер шле список умов і гравцеві, а не лише майстрові', async () => {
    const events = mkdtempSync(join(tmpdir(), 'holotable-f175-'));
    server = await start(0, { eventsDir: events, charactersDir: CHARACTERS, repoDir: events, stateDir: join(root, 'state') });
    const open = async (hello: Record<string, unknown>): Promise<FromServer[]> => {
      const socket = new WebSocket(`ws://127.0.0.1:${server?.port ?? 0}`);
      const heard: FromServer[] = [];
      socket.on('message', (raw) => heard.push(JSON.parse(raw.toString('utf8')) as FromServer));
      await new Promise<void>((done, fail) => { socket.on('open', () => done()); socket.on('error', fail); });
      socket.send(JSON.stringify({ type: 'hello', ...hello }));
      await new Promise((r) => setTimeout(r, 400));
      socket.close();
      return heard;
    };
    const player = await open({ role: 'player', character: 'krinzh-dor' });
    const briefs = player.find((m) => m.type === 'briefs');
    const names = (briefs as { conditions?: string[] } | undefined)?.conditions ?? [];
    expect(names.length, 'гравцеві прийшов список умов').toBeGreaterThan(5);
    expect(names, 'у ньому книжкові умови').toContain('Frightened');
    expect(names, 'виснаження в ньому немає — у нього свої рівні').not.toContain('Exhaustion');
    // The glossary index itself still goes to the GM alone: it is big, and the phone
    // does not need it.
    expect(player.some((m) => m.type === 'glossary-index'), 'індекс глосарію гравцеві не шлють').toBe(false);
    const gm = await open({ role: 'gm' });
    expect(gm.some((m) => m.type === 'glossary-index'), 'майстрові — шлють').toBe(true);
  });

  it('умову накладає сам гравець, і це йде зміною стану, а не вигаданим полем', () => {
    const sent: CharacterState[] = [];
    const html = renderToStaticMarkup(createElement(Managed, {
      state: { conditions: [] }, sendChange: (changes: CharacterState) => sent.push(changes), choices: BOOK,
    }));
    expect(html, 'селект на місці').toContain('Накласти умову');
    // Nothing is sent by rendering alone — the press is a person's (ADR 0007).
    expect(sent, 'саме малювання нічого не шле').toEqual([]);
  });
});
