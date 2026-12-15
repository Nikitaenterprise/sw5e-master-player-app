// Test for F-185. The GM's screen: tabs across the top, and a feed the mouse resizes.
//
// The owner, 15.12.2026: "the list of tabs eats precious room on the left, the tabs have
// to go up top (like tabs in a browser). The feed can stay where it is but with its width
// changed by holding the left mouse button on its edge (like modular windows)".
//
// The room was real: the rail held its 190 px whatever the tab, and the work in the middle
// is where three columns of the story tab (F-168), the party cards and the combat board
// all have to fit. The feed, for its part, was 360 px and no argument.
//
// What is held here: the tabs stand ABOVE the work and none of them was lost on the way;
// the handle is a real separator a keyboard can reach; and the width is clamped, read back
// from this browser and reset — the arithmetic of the drag included, because the one thing
// a resize gets backwards is the direction.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { CombatState, Fighter } from '../packages/protocol/src/index.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { EMPTY, type Snapshot } from '../apps/web/src/connection.js';
import { FEED_WIDTH, GmScreen, clampFeed, feedAfterDrag, feedAfterKey, feedFromMemory } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const summaries = computeSummaries(root, join(import.meta.dirname, 'fixtures', 'characters', 'source-exports'));
const css = readFileSync(join(root, 'apps', 'web', 'src', 'style.css'), 'utf8');

const fighter = (id: string, name: string): Fighter => ({
  id, kind: 'character', character: id, name, modifier: 0, roll: 12, total: 12, said: null, counts: 'app', dexterity: 0,
});

/** The GM's screen as the browser gets it: real markup, not stripped to text. */
function gmHtml(over: Partial<Snapshot> = {}): string {
  const snapshot: Snapshot = {
    ...EMPTY,
    characters: { 'krinzh-dor': {}, 'sandra-vong': {} },
    sheets: { 'krinzh-dor': summaries['krinzh-dor'], 'sandra-vong': summaries['sandra-vong'] } as Snapshot['sheets'],
    ...over,
  };
  return renderToStaticMarkup(createElement(GmScreen, {
    snapshot, controls: { current: null }, conditionChoices: [],
  } as Parameters<typeof GmScreen>[0]));
}

/** One CSS rule by its selector, as written in the stylesheet. */
function rule(selector: string): string {
  const at = css.indexOf(`${selector} {`);
  expect(at, `у стилях немає правила «${selector}»`).toBeGreaterThan(-1);
  return css.slice(at, css.indexOf('}', at) + 1);
}

describe('F-185 · екран майстра: вкладки згори, ширина стрічки мишкою', () => {
  it('вкладки стоять над роботою, а не збоку, і жодна не загубилась', () => {
    const html = gmHtml();
    expect(html, 'лівої колонки вкладок більше немає').not.toContain('gm-rail');
    expect(html).toContain('class="gm-tabs');
    // Above, not beside: in the markup the tabs come before the work, and the stylesheet
    // gives them the whole first row of the grid.
    expect(html.indexOf('gm-tabs')).toBeLessThan(html.indexOf('gm-main'));
    expect(rule('.gm-tabs')).toContain('grid-column: 1 / -1');
    expect(rule('.gm-tabs')).toContain('grid-row: 1');
    expect(rule('.gm-main')).toContain('grid-row: 2');
    for (const tab of ['Партія', 'Сюжет', 'Бій', 'Сцена', 'Речі', 'Корабель', 'Роздатки', 'Стіл', 'Бестіарій', 'Предмети', 'Сили й маневри', 'Довідник ↗']) {
      expect(html, `вкладка «${tab}»`).toContain(tab);
    }
    // Eleven tabs and the link out; the row scrolls sideways instead of wrapping.
    expect([...html.matchAll(/<button type="button"[^>]*>(?:(?!<\/nav>)[\s\S])*?<\/button>/g)].length).toBeGreaterThanOrEqual(11);
    expect(rule('.gm-tabs')).toContain('overflow-x: auto');
  });

  it('позначка бою лишилась на вкладці «Бій»', () => {
    const combat: CombatState = { round: 1, turn: 'sandra-vong', order: [fighter('sandra-vong', 'Сандра Вонг')] };
    const html = gmHtml({ combat });
    const tabs = html.slice(html.indexOf('gm-tabs'), html.indexOf('</nav>'));
    expect(tabs, 'вогник «бій триває» на вкладці').toContain('Бій триває');
    expect(gmHtml(), 'без бою вогника немає').not.toContain('Бій триває');
  });

  it('ручка — справжній роздільник, і клавіатура її бачить', () => {
    const html = gmHtml();
    const grip = html.slice(html.indexOf('class="gm-grip'), html.indexOf('>', html.indexOf('class="gm-grip')) + 1);
    expect(grip).toContain('role="separator"');
    expect(grip).toContain('aria-orientation="vertical"');
    expect(grip).toContain('tabindex="0"');
    expect(grip).toContain(`aria-valuenow="${String(FEED_WIDTH.start)}"`);
    expect(grip).toContain(`aria-valuemin="${String(FEED_WIDTH.min)}"`);
    expect(grip).toContain(`aria-valuemax="${String(FEED_WIDTH.max)}"`);
    // The width the screen starts with is the one the grid reads.
    expect(html).toContain(`--feed:${String(FEED_WIDTH.start)}px`);
    expect(rule('.gm-layout')).toContain('var(--feed');
    expect(rule('.gm-grip')).toContain('cursor: col-resize');
  });

  it('тягнути ліворуч — ширше, праворуч — вужче, і завжди в межах', () => {
    expect(feedAfterDrag(320, 1000, 900), 'ліворуч на 100 — ширше на 100').toBe(420);
    expect(feedAfterDrag(320, 1000, 1040), 'праворуч на 40 — вужче на 40').toBe(280);
    expect(feedAfterDrag(320, 1000, 1500), 'вужче за межу не дає').toBe(FEED_WIDTH.min);
    expect(feedAfterDrag(320, 1000, 0), 'ширше за межу теж ні').toBe(FEED_WIDTH.max);
    // A narrow laptop: the work keeps its own room, so the roof comes down with the
    // window — on 1000 px the feed stops at 480, not at its own 560.
    expect(feedAfterDrag(320, 1000, 200, 1000)).toBe(480);
    expect(clampFeed(400, 1000), 'усередині стелі — як просили').toBe(400);
    expect(clampFeed(10_000, 1920)).toBe(FEED_WIDTH.max);
    expect(clampFeed(10_000, 700), 'геть вузьке вікно — лишається підлога').toBe(FEED_WIDTH.min);
    expect(clampFeed(320.4), 'половини пікселя не буває').toBe(320);
  });

  it('стрілки роблять те саме, чуже натискання — нічого', () => {
    expect(feedAfterKey(320, 'ArrowLeft', false)).toBe(336);
    expect(feedAfterKey(320, 'ArrowRight', false)).toBe(304);
    expect(feedAfterKey(320, 'ArrowLeft', true)).toBe(368);
    expect(feedAfterKey(320, 'Home', false)).toBe(FEED_WIDTH.max);
    expect(feedAfterKey(320, 'End', false)).toBe(FEED_WIDTH.min);
    expect(feedAfterKey(FEED_WIDTH.min, 'ArrowRight', false), 'нижче межі не падає').toBe(FEED_WIDTH.min);
    expect(feedAfterKey(320, 'Enter', false)).toBeNull();
    expect(feedAfterKey(320, 'a', false)).toBeNull();
  });

  it('памʼять браузера: число береться, сміття — ні, межі тримаються', () => {
    expect(feedFromMemory('480')).toBe(480);
    expect(feedFromMemory(null), 'нічого не збережено — типова').toBe(FEED_WIDTH.start);
    expect(feedFromMemory(''), 'порожній рядок — типова').toBe(FEED_WIDTH.start);
    expect(feedFromMemory('нісенітниця')).toBe(FEED_WIDTH.start);
    expect(feedFromMemory('-100')).toBe(FEED_WIDTH.start);
    expect(feedFromMemory('9999'), 'збережене з іншого монітора ріжеться').toBe(FEED_WIDTH.max);
    expect(feedFromMemory('10')).toBe(FEED_WIDTH.min);
  });

  it('вузьке вікно: стрічка йде під роботу, і тягнути там нічого', () => {
    const narrow = css.slice(css.indexOf('@media (max-width: 1199px)'));
    const block = narrow.slice(0, narrow.indexOf('\n}\n') + 3);
    expect(block).toContain('grid-template-columns: minmax(0, 1fr)');
    expect(block, 'ручки на вузькому екрані немає').toMatch(/\.gm-grip \{ display: none; \}/);
    expect(block, 'стрічка стає під роботою').toMatch(/\.gm-feed \{[^}]*grid-column: 1;[^}]*position: static;/);
  });
});
