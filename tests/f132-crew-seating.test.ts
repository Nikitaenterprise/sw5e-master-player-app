// Test for F-132. The crew on paper: one A4 sheet per manned station and one plan of
// who sits where.
//
// The owner's check: print the seating — five station sheets and one with the plan; hand
// them out at the table, and everyone sees what they can do. So: a station sheet is built
// from the same paper kit as the people's sheets; it names who sits there and the
// station's own action with the book's text; the ship's saves and guns are printed as
// THIS person rolls them (the ship's part plus their proficiency bonus); what the rank
// gives and what was taken is there with the power die and the prerequisite; the other
// actions are listed short. The plan draws all six stations — the free one too.
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { RoleCard, ShipSummary } from '../packages/protocol/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { loadShips } from '../apps/server/src/ships.js';
import { loadDeployments } from '../apps/server/src/deployments.js';
import { roleCards, shipActionCards } from '../apps/server/src/roles.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { loadGlossary } from '../apps/server/src/glossary.js';
import { SeatingChart, StationSheet, SEATS, bookText } from '../apps/web/src/StationSheets.js';
import { pagesFor } from '../tools/print-snapshots.js';

const root = join(import.meta.dirname, '..');
const compendium = loadCompendium({ root });
const zorya = loadShips(join(import.meta.dirname, 'fixtures', 'ships'), compendium).summaries['mandrivna-zorya'] as ShipSummary;
const deployments = loadDeployments(join(import.meta.dirname, 'fixtures', 'characters', 'deployments'));
const sheets = computeSummaries(root, join(import.meta.dirname, 'fixtures', 'characters', 'source-exports'));
const { terms } = loadGlossary(join(root, 'state'));
const names = Object.fromEntries(Object.entries(sheets).map(([slug, s]) => [slug, s.name]));
const cards = roleCards(compendium, zorya.crew, deployments.byCharacter, names);
const actions = shipActionCards(compendium);
const card = (deployment: string): RoleCard => cards.find((c) => c.deployment === deployment) as RoleCard;

const station = (c: RoleCard): string => renderToStaticMarkup(createElement(StationSheet, {
  card: c,
  actions,
  ship: zorya,
  sheet: c.character === null ? undefined : sheets[c.character],
  glossary: terms,
  mode: 'both' as const,
  session: 2,
  printedAt: new Date(2026, 11, 10),
}));
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/\s+/g, ' ');

describe('F-132 розсадка екіпажу: аркуш станції й схема місць', () => {
  it('аркуш станції зібрано з паперового набору, і він один на станцію', () => {
    const html = station(card('Gunner'));
    for (const cls of ['paper paper-sheet', 'paper-head', 'paper-pill', 'paper-skill', 'sheet-foot', 'station-texts']) {
      expect(html.includes(cls), `на аркуші немає ${cls}`).toBe(true);
    }
    expect(html.match(/paper-sheet/g)).toHaveLength(1);
  });

  it('шапка: станція, хто сидить, ранг, корабель і головна дія', () => {
    const t = text(station(card('Gunner')));
    expect(t).toMatch(/Навідник \(Gunner\) Станція корабля Алістер Хто сидить 1 · спеціальність Ранг Мандрівна Зоря Корабель Вогонь \(Fire\) Головна дія/);
    expect(text(station(card('Pilot')))).toContain('Штурвал (Helm) Головна дія');
  });

  it('головна дія — текстом книги, решта дій — коротко, без повтору головної', () => {
    const t = text(station(card('Gunner')));
    const fire = actions.find((a) => a.name === 'Fire');
    expect(fire).toBeDefined();
    expect(t).toContain('Головна дія — Вогонь (Fire)');
    const others = t.slice(t.indexOf('Інші дії в бою'));
    expect(others, 'Fire не повторюється серед інших').not.toMatch(/\bFire\b(?! — це звичайна атака)/);
    for (const name of ['Boost', 'Detect', 'Helm', 'Patch']) expect(others).toContain(name);
    expect(others).toContain('лише пілот');
    expect(others).toContain('Дії Helm (керування) бере лише пілот');
  });

  it('сейви й влучання — як кидає саме ця людина: частка корабля + її бонус майстерності', () => {
    const alister = sheets['alister'];
    expect(alister?.proficiencyBonus).toBe(2);
    const html = station(card('Gunner'));
    const t = text(html);
    expect(t, 'влучання +3 = Мудрість корабля +1 + бонус +2').toMatch(/\+3 Влучання гарматами/);
    expect(t).toMatch(/\+2 Твій бонус майстерності/);
    for (const [ability, save] of Object.entries(zorya.savingThrows)) {
      const uk = terms[`ability.${ability.toLowerCase()}`] as string;
      const total = save.modifier + 2;
      const sign = total >= 0 ? `+${total}` : String(total);
      expect(t, `сейв ${ability}`).toContain(`${save.proficient ? '●' : '○'} ${sign} ${uk}`);
    }
  });

  it('вільна станція не вигадує ні людини, ні числа', () => {
    const t = text(station(card('Technician')));
    expect(t).toContain('вільна Хто сидить');
    expect(t).toContain('? Твій бонус майстерності');
    expect(t).toMatch(/\+1 \+ \? Влучання гарматами/);
    expect(t).toContain('Ніхто не стоїть на цій станції');
  });

  it('ранг, узяте й авантюри — з книги, з кубиком живлення й вимогою', () => {
    const t = text(station(card('Pilot')));
    expect(t).toContain('Здібності станції · ранг 1');
    expect(t).toContain('Break the Lock');
    expect(t).toContain('Кубик живлення: Двигуни (Engines)');
    expect(t).toContain('Авантюри');
    expect(t).toContain('Slippery Pilot');
  });

  it('схема: усі шість станцій на плані корабля, вільна теж, з іменами й головною дією', () => {
    const html = renderToStaticMarkup(createElement(SeatingChart, {
      cards, ship: zorya, session: 2, printedAt: new Date(2026, 11, 10),
    }));
    const t = text(html);
    expect(SEATS.map((s) => s.deployment).sort()).toEqual(cards.map((c) => c.deployment).sort());
    expect(html.match(/seating-seat/g)).toHaveLength(6);
    expect(html, 'корпус корабля намальовано').toContain('seating-hull');
    expect(html, 'пілот — у носі').toContain('grid-area:pilot');
    expect(t).toContain('Хто де сидить');
    expect(t).toContain('5 з 6 Зайнято станцій');
    for (const seat of zorya.crew) expect(t).toContain(names[seat.character] as string);
    expect(html, 'вільна станція позначена').toMatch(/seating-seat free[^>]*grid-area:technician/);
    expect(t).toContain('головна дія: Regenerate Shields');
  });

  it('службові позначки верстальника з архіву на папір не потрапляють', () => {
    expect(bookText('roll the tech die twice and take either result. \\pagebreakNum')).toBe('roll the tech die twice and take either result.');
    for (const c of cards) expect(station(c), c.deployment).not.toContain('pagebreak');
  });

  it('знімки друку мають файл розсадки', () => {
    const pages = pagesFor({ sheets, roles: cards.map((c) => ({ deployment: c.deployment })) });
    expect(pages.find((p) => p.url === '/?as=ship&what=cards')?.file).toBe('Розсадка екіпажу');
  });
});
