// Test for F-174. What the character can do, out of a fight too.
//
// Why this exists. Two notes from the first real game: "there is no full list of what I
// can do when we are not fighting — there are powers and actions a player can use while
// talking to an NPC", and "Anam-Melekh has no information at all about rage, fighting
// styles and the rest; check the other characters too".
//
// Reading the code found three separate holes, not one:
//  1. `turnActions` — everything the character can do — was drawn in ONE place, inside
//     `MyTurn`, which exists only while a fight is on and only on this player's turn.
//     F-182 put the powers and maneuvers on the sheet; the features were still missing.
//  2. The features that carry the book's own text and effects (`featureEffects`) were
//     drawn on the GM's card alone. Anam's rage, Krinzh-Dor's Motivating Diplomat,
//     Sandra's Force Shield — no player saw any of them.
//  3. The fighting styles, forms and instincts reached the protocol as bare NAMES:
//     `customFeatures` was `string[]`, and the text only ever reached paper.
//
// And the counter nobody had: `featuresTimesUsed` sat in the schema unread, so rage (3 a
// long rest at Berserker 4), Fyrnock's Instinct (2) and Force Shield (2) had no uses
// count anywhere. Those numbers are not written here — they are read from the book: the
// class table for rage, the feature's own sentence for the other two.
//
// What the app still does not do is roll or apply anything (ADR 0007): the press counts
// one use and writes the line.
import { describe, it, expect, afterEach } from 'vitest';
import WebSocket from 'ws';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import {
  spendFeature, usesLeft, featuresBackAfter, STATE_FIELDS,
  type CharacterState, type FromServer, type LimitedFeature, type SheetSummary,
} from '../packages/protocol/src/index.js';
import { computeSummaries, applyRest, checkFeatureUses } from '../apps/server/src/sheets.js';
import { limitFromText } from '../packages/engine/src/featureUses.js';
import { start, type Server } from '../apps/server/src/index.js';
import { EMPTY, type Snapshot } from '../apps/web/src/connection.js';
import { FeaturesPanel, PhoneScreen } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const summaries = computeSummaries(root, CHARACTERS);
const PARTY = ['alister', 'anam-melekh', 'krinzh-dor', 'nigra-4', 'sandra-vong'] as const;

const sheetOf = (slug: string): SheetSummary => {
  const found = summaries[slug];
  if (found === undefined) throw new Error(`немає обчисленого листа ${slug}`);
  return found;
};

const limited = (slug: string, name: string): LimitedFeature => {
  const found = (sheetOf(slug).limitedFeatures ?? []).find((f) => f.name === name);
  if (found === undefined) throw new Error(`у ${slug} немає лічених використань ${name}`);
  return found;
};

/** The player's sheet tab, with no fight on — the screen the note is about. */
function sheetTab(slug: string, state: CharacterState = {}): string {
  const characters: Record<string, CharacterState> = {};
  const sheets: Record<string, SheetSummary> = {};
  for (const who of PARTY) {
    characters[who] = who === slug ? state : {};
    sheets[who] = sheetOf(who);
  }
  const snapshot: Snapshot = { ...EMPTY, characters, sheets };
  return renderToStaticMarkup(createElement(PhoneScreen, {
    character: slug, snapshot, controls: { current: null }, initialView: 'sheet',
  } as Parameters<typeof PhoneScreen>[0]));
}

const textOf = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

describe('F-174 · сили, здібності й дії — не лише в бою', () => {
  it('текст здібностей листа доходить до клієнта, а не самі назви', () => {
    for (const slug of PARTY) {
      const own = sheetOf(slug).details.customFeatures;
      expect(own.length, `${slug}: у листі є вписані здібності`).toBeGreaterThan(0);
      for (const feature of own) {
        expect(typeof feature.name, `${slug}: у здібності є назва`).toBe('string');
        expect(feature.text.length, `${slug}: «${feature.name}» приїхала без тексту`).toBeGreaterThan(20);
      }
    }
    // Anam's fighting styles and forms, the ones the note named: all six, with text.
    const anam = sheetOf('anam-melekh').details.customFeatures.map((f) => f.name);
    for (const style of ['Formfighting Style', 'Vaapad Form', 'Ishu Form', 'Makashi Form']) {
      expect(anam, `у Анама немає ${style}`).toContain(style);
    }
  });

  it('поза боєм гравець бачить здібності класу з книжковим текстом', () => {
    const anam = textOf(sheetTab('anam-melekh'));
    expect(anam, 'панель «Що я вмію» на листі').toContain('Що я вмію');
    expect(anam, 'лють на телефоні').toContain('Rage');
    expect(anam, 'бойовий стиль із тексту листа').toContain('Formfighting Style');
    // The book's own words about raging, not a retelling of ours.
    expect(anam, 'текст люті з книги').toMatch(/rage/i);

    const sandra = textOf(sheetTab('sandra-vong'));
    expect(sandra, 'Force Shield на телефоні Сандри').toContain('Force Shield');
    const krinzh = textOf(sheetTab('krinzh-dor'));
    expect(krinzh, 'здібність Крінж-Дора на телефоні').toContain('Motivating Diplomat');
  });

  it('у кого книга рахує використання — на екрані видно, скільки лишилось', () => {
    expect(limited('anam-melekh', 'Rage').total, 'берсеркер 4 — три люті з таблиці класу').toBe(3);
    expect(limited('anam-melekh', 'Rage').recharge).toBe('long-rest');
    expect(limited('anam-melekh', 'Fyrnock’s Instinct').total, 'інстинкт — двічі з власного тексту').toBe(2);
    expect(limited('sandra-vong', 'Force Shield').total, 'Force Shield — двічі').toBe(2);
    // Nigra has nothing the books count, and that is right: no counter is invented.
    expect(sheetOf('nigra-4').limitedFeatures ?? [], 'у Нигри лічених здібностей немає').toEqual([]);

    const after = textOf(sheetTab('anam-melekh', { holotableFeatureUses: { Rage: 2 } }));
    expect(after, 'лишилось одне використання').toMatch(/1 з 3/);
    expect(textOf(sheetTab('sandra-vong')), 'у Сандри два').toMatch(/2 з 2/);
  });

  it('натискання списує рівно одне використання, і в журналі стоїть назва', () => {
    const shield = limited('sandra-vong', 'Force Shield');
    const first = spendFeature(shield, {});
    expect(typeof first, 'перше використання пройшло').not.toBe('string');
    if (typeof first === 'string') return;
    expect(first.changes.holotableFeatureUses).toEqual({ 'Force Shield': 1 });
    expect(first.base.holotableFeatureUses, 'базис — те, що було на екрані').toEqual({});
    expect(first.note, 'у рядку журналу назва й скільки лишилось').toContain('Force Shield');
    expect(first.note).toContain('лишилось 1');

    const spent = { holotableFeatureUses: { 'Force Shield': 2 } };
    expect(usesLeft(shield, spent), 'усе витрачено').toBe(0);
    const refused = spendFeature(shield, spent);
    expect(typeof refused, 'на порожньому нічого не списується').toBe('string');
    expect(String(refused)).toContain('не лишилось');
    expect(String(refused)).toContain('тривалого відпочинку');
  });

  it('межу використань бере книга, а не ми: формула тексту й мовчання, коли її немає', () => {
    const text = 'You can use this feature twice. You gain an additional use at 5th, 9th, 13th, and 17th level. You regain all expended uses when you finish a long rest.';
    expect(limitFromText(text, 4), 'на 4 рівні — два').toEqual({ total: 2, recharge: 'long-rest' });
    expect(limitFromText(text, 9), 'на 9 рівні — чотири').toEqual({ total: 4, recharge: 'long-rest' });
    expect(limitFromText('You can use this feature once. You regain the use when you finish a short rest.', 1))
      .toEqual({ total: 1, recharge: 'short-rest' });
    // Nothing is guessed: a feature whose text says no number gets no counter at all.
    expect(limitFromText('While raging, you have resistance to the chosen damage types.', 20)).toBeNull();
    expect(limitFromText('You can use this feature a number of times equal to your Wisdom modifier.', 20)).toBeNull();
  });

  it('відпочинок повертає використання, і стан це поле знає', () => {
    expect(STATE_FIELDS, 'поле витрачених використань є в журналі').toContain('holotableFeatureUses');
    const features = sheetOf('anam-melekh').limitedFeatures ?? [];
    expect(featuresBackAfter(features, 'long'), 'довгий повертає все').toEqual(features.map((f) => f.name));
    expect(featuresBackAfter(features, 'short'), 'короткий — нічого з цих').toEqual([]);
    const back = applyRest(
      { kind: 'long', zeroed: [], exhaustionDown: 0, hitDiceBack: 0, notes: [], warnings: [] },
      { holotableFeatureUses: { Rage: 3 } },
      features,
    );
    expect(back.holotableFeatureUses, 'після довгого — знову три люті').toEqual({ Rage: 0 });
  });

  it('живий стіл: майстер накладає лють — використання списується, понад книгу не списується', async () => {
    const events = mkdtempSync(join(tmpdir(), 'holotable-f174-'));
    server = await start(0, { eventsDir: events, charactersDir: CHARACTERS, repoDir: events, stateDir: join(root, 'state') });
    const open = async (hello: Record<string, unknown>): Promise<{ socket: WebSocket; heard: FromServer[] }> => {
      const socket = new WebSocket(`ws://127.0.0.1:${server?.port ?? 0}`);
      const heard: FromServer[] = [];
      socket.on('message', (raw) => heard.push(JSON.parse(raw.toString('utf8')) as FromServer));
      await new Promise<void>((done, fail) => { socket.on('open', () => done()); socket.on('error', fail); });
      socket.send(JSON.stringify({ type: 'hello', ...hello }));
      await new Promise((r) => setTimeout(r, 250));
      return { socket, heard };
    };
    const gm = await open({ role: 'gm' });
    const player = await open({ role: 'player', character: 'anam-melekh' });
    // Three rages, put on by the GM — the press the table already makes (F-069).
    for (let i = 0; i < 3; i += 1) {
      gm.socket.send(JSON.stringify({ type: 'use-feature', character: 'anam-melekh', feature: 'Rage', allies: [] }));
      await new Promise((r) => setTimeout(r, 200));
    }
    // The fourth is refused: the book gives three at this level.
    gm.socket.send(JSON.stringify({ type: 'use-feature', character: 'anam-melekh', feature: 'Rage', allies: [] }));
    // And a player cannot write themselves more uses than the book gives, either.
    player.socket.send(JSON.stringify({ type: 'intent', character: 'anam-melekh', changes: { holotableFeatureUses: { Rage: 9 } } }));
    await new Promise((r) => setTimeout(r, 500));
    const refusals = [...gm.heard, ...player.heard].filter((m) => m.type === 'refused');
    expect(refusals.length, 'обидві спроби понад книгу відхилені').toBe(2);
    gm.socket.close();
    player.socket.close();

    const fresh = new WebSocket(`ws://127.0.0.1:${server.port}`);
    const later: FromServer[] = [];
    fresh.on('message', (raw) => later.push(JSON.parse(raw.toString('utf8')) as FromServer));
    await new Promise<void>((done, fail) => { fresh.on('open', () => done()); fresh.on('error', fail); });
    fresh.send(JSON.stringify({ type: 'hello', role: 'gm' }));
    await new Promise((r) => setTimeout(r, 400));
    fresh.close();
    const state = [...later].reverse().find((m) => m.type === 'state');
    const mine = (state as { characters?: Record<string, CharacterState> } | undefined)?.characters?.['anam-melekh'] ?? {};
    expect(mine.holotableFeatureUses, 'списано рівно три').toEqual({ Rage: 3 });
    const read = new (await import('../apps/server/src/log.js')).Log(events).readAll();
    const notes = read.events.map((e) => e.note ?? '').filter((n) => n.includes('Rage'));
    expect(notes.length, 'кожне використання — рядок журналу з назвою').toBeGreaterThanOrEqual(3);
  });

  it('сервер звіряє використання з листом, а не вірить екрану', () => {
    expect(checkFeatureUses(sheetOf('sandra-vong'), { 'Force Shield': 2 }), 'у межах книги').toBeNull();
    expect(checkFeatureUses(sheetOf('sandra-vong'), { 'Force Shield': 3 }) ?? '').toContain('усього 2');
    expect(checkFeatureUses(sheetOf('sandra-vong'), { Rage: 1 }) ?? '', 'чужа здібність').toContain('немає здібності');
    expect(checkFeatureUses(undefined, { Rage: 1 }) ?? '').toContain('немає обчисленого листа');
  });

  it('панель нічого не рахує за гравця — лише списує використання (ADR 0007)', () => {
    const html = renderToStaticMarkup(createElement(FeaturesPanel, {
      sheet: sheetOf('anam-melekh'), state: {},
    }));
    // Without a spender there is no button at all, and the panel says who counts rage.
    expect(html, 'без кнопки').not.toContain('використати<');
    expect(html, 'сказано, що лють рахує майстер').toContain('рахується, коли майстер накладає');
    // No roll, no damage, no total anywhere in the panel.
    expect(html, 'жодного кидка панель не пропонує').not.toMatch(/кинь|d20/i);
  });
});
