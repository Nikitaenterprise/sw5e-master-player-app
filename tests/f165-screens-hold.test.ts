// Test for F-165. Whole screens, not single components.
//
// Why this exists. Between the four-screen demo of 28.11 and the first real game of
// 13.12 the owner concluded that the interface had been broken: the skills were there
// when he tested and gone at the table. Git says otherwise — the sheet tab is byte for
// byte what it was on 28.11 — but the complaint was fair all the same, and so was the
// request behind it.
//
// The gap it exposed is not that screens are untested. 110 test files render something.
// The gap is WHAT they render: a component, with props written out by hand. A wrong prop
// at the CALL SITE is then invisible. F-167 lives in exactly that blind spot — the station
// card is handed `fighting: true` by a test and dutifully says "a space battle is on",
// while App.tsx passes that prop from `snapshot.combat !== null` without ever asking
// whether the fight is in space.
//
// So these tests build a snapshot, hand it to a whole screen, and hold the list of what
// the owner must be able to see. They fail by naming the panel that went missing, because
// "the html changed" is a failure nobody reads — they would just update the snapshot.
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { CharacterState, SheetSummary } from '../packages/protocol/src/index.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { EMPTY, type Snapshot } from '../apps/web/src/connection.js';
import { GmScreen, PhoneScreen } from '../apps/web/src/App.js';
import { name } from '../apps/web/src/characters.js';

const root = join(import.meta.dirname, '..');
const FROZEN = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const summaries = computeSummaries(root, FROZEN);
const PARTY = ['alister', 'anam-melekh', 'krinzh-dor', 'nigra-4', 'sandra-vong'] as const;

const sheetOf = (slug: string): SheetSummary => {
  const found = summaries[slug];
  if (found === undefined) throw new Error(`немає обчисленого листа ${slug}`);
  return found;
};

/** The snapshot every screen here starts from: the whole party, as the server sends it. */
function snapshotOf(over: Partial<Snapshot> = {}): Snapshot {
  const characters: Record<string, CharacterState> = {};
  const sheets: Record<string, SheetSummary> = {};
  for (const slug of PARTY) {
    characters[slug] = {};
    sheets[slug] = sheetOf(slug);
  }
  return { ...EMPTY, characters, sheets, ...over };
}

/** Visible text of a whole screen, tags stripped — what a person reads, not the markup. */
const textOf = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

const phone = (slug: string, view: string, over: Partial<Snapshot> = {}): string =>
  textOf(renderToStaticMarkup(createElement(PhoneScreen, {
    character: slug, snapshot: snapshotOf(over), controls: { current: null }, initialView: view,
  } as Parameters<typeof PhoneScreen>[0])));

const gm = (view: string, over: Partial<Snapshot> = {}): string =>
  textOf(renderToStaticMarkup(createElement(GmScreen, {
    snapshot: snapshotOf(over), controls: { current: null }, conditionChoices: ['Prone'], initialView: view,
  } as Parameters<typeof GmScreen>[0])));

/**
 * What has to be on the player's sheet tab. `only` marks a panel that is not for every
 * character — a sheet without weapons shows no weapons panel, and that is right.
 */
const SHEET_PANELS: { label: string; what: string; only?: (sheet: SheetSummary) => boolean }[] = [
  { label: 'Діє на тебе', what: 'ефекти, що діють на персонажа' },
  { label: 'Характеристики', what: 'шість характеристик з модифікаторами' },
  { label: 'Зброя', what: 'зброя з бонусом влучання', only: (s) => s.attacks.length > 0 },
  { label: 'Мій стан', what: 'ХП, поінти, умови — те, що гравець міняє сам' },
  { label: 'Кубики здоровʼя', what: 'кубики здоровʼя', only: (s) => s.hitDice.length > 0 },
  { label: 'Навички', what: 'усі вісімнадцять навичок' },
  { label: 'Довідник', what: 'посилання в довідник' },
];

/** The five tabs at the bottom of the phone, and a word each one must show. */
const PHONE_TABS: { view: string; label: string; marker: string }[] = [
  { view: 'sheet', label: 'Лист', marker: 'Мій стан' },
  { view: 'scene', label: 'Сцена', marker: 'За столом зараз' },
  { view: 'items', label: 'Речі', marker: 'Кредити' },
  { view: 'ship', label: 'Корабель', marker: 'Корабля в грі немає' },
  { view: 'handouts', label: 'Роздатки', marker: 'Роздаток від майстра ще немає' },
];

/** Every tab of the GM's screen, and a word each one must show with an empty table. */
const GM_TABS: { view: string; label: string; marker: string }[] = [
  { view: 'party', label: 'Партія', marker: 'Партія —' },
  { view: 'story', label: 'Сюжет', marker: 'Сюжет' },
  { view: 'combat', label: 'Бій', marker: 'Бій' },
  { view: 'scene', label: 'Сцена', marker: 'Сцена' },
  { view: 'items', label: 'Речі', marker: 'Речі' },
  { view: 'ship', label: 'Корабель', marker: 'Корабель' },
  { view: 'handouts', label: 'Роздатки', marker: 'Роздатки' },
  { view: 'table', label: 'Стіл', marker: 'Хто рахує кидки' },
  { view: 'bestiary', label: 'Бестіарій', marker: 'Бестіарій' },
  { view: 'gear', label: 'Предмети', marker: 'Предмети' },
  { view: 'powers', label: 'Сили й маневри', marker: 'Сили й маневри' },
];

describe('F-165 · екрани тримають те, що на них мусить бути', () => {
  it('на листі кожного з пʼятьох — усі панелі, і жодна не зникла', () => {
    const missing: string[] = [];
    for (const slug of PARTY) {
      const text = phone(slug, 'sheet');
      for (const panel of SHEET_PANELS) {
        if (panel.only !== undefined && !panel.only(sheetOf(slug))) continue;
        if (!text.includes(panel.label)) missing.push(`${slug}: з листа зникла панель «${panel.label}» — ${panel.what}`);
      }
    }
    expect(missing, `з екрана гравця зникли панелі:\n${missing.join('\n')}`).toEqual([]);
  });

  it('усі пʼять вкладок телефона на місці й кожна щось показує', () => {
    const broken: string[] = [];
    for (const tab of PHONE_TABS) {
      const text = phone('krinzh-dor', tab.view);
      for (const other of PHONE_TABS) {
        if (!text.includes(other.label)) broken.push(`на вкладці «${tab.label}» немає кнопки вкладки «${other.label}»`);
      }
      if (!text.includes(tab.marker)) broken.push(`вкладка «${tab.label}» порожня — немає «${tab.marker}»`);
    }
    expect(broken, `вкладки телефона:\n${broken.join('\n')}`).toEqual([]);
  });

  it('кожна вкладка екрана майстра малюється зі снапшота й щось показує', () => {
    const broken: string[] = [];
    for (const tab of GM_TABS) {
      let text = '';
      try {
        text = gm(tab.view);
      } catch (error) {
        broken.push(`вкладка «${tab.label}» впала: ${(error as Error).message}`);
        continue;
      }
      if (!text.includes(tab.marker)) broken.push(`вкладка «${tab.label}» порожня — немає «${tab.marker}»`);
      for (const other of GM_TABS) {
        if (!text.includes(other.label)) broken.push(`на вкладці «${tab.label}» немає кнопки вкладки «${other.label}»`);
      }
    }
    expect(broken, `вкладки екрана майстра:\n${broken.join('\n')}`).toEqual([]);
  });

  it('у майстра на вкладці «Партія» — усі пʼятеро, з числами з рушія', () => {
    const text = gm('party');
    // The card shows the short name the app itself uses, not the sheet's full one.
    const missing = PARTY.filter((slug) => !text.includes(name(slug)));
    expect(missing, `на екрані майстра немає карток: ${missing.join(', ')}`).toEqual([]);
    expect(text, 'числа на картці — з рушія').toContain(String(sheetOf('anam-melekh').maxHitPoints));
  });

  it('сторож справді ловить зниклу панель, а не просто зелений', () => {
    // The guard above is worth only as much as its ability to fail. A sheet rendered for
    // a character the snapshot has no sheet for loses the panels that need one, and the
    // test must say which — this is the same path a deleted panel takes.
    const text = textOf(renderToStaticMarkup(createElement(PhoneScreen, {
      character: 'krinzh-dor',
      snapshot: { ...EMPTY, characters: { 'krinzh-dor': {} }, sheets: {} },
      controls: { current: null },
      initialView: 'sheet',
    } as Parameters<typeof PhoneScreen>[0])));
    expect(text, 'без листа панель характеристик зникає — саме це сторож і мусить бачити')
      .not.toContain('Характеристики');
    expect(text, 'а «Мій стан» лишається, бо він не від листа').toContain('Мій стан');
  });
});
