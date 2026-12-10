// Test for F-146. The station sheets in Ukrainian: a short line for every station
// ability, technique, venture and combat action the party has.
//
// The owner's check: print the seating — on Sandra's sheet it says in Ukrainian what
// Hacked Communications and Disarming Shot do. So: every such name in the party has a line
// in state/i18n/uk/summaries.json (the same file as F-143, edited by hand like the
// glossary); the server hands the lines out with the cards for paper; the sheet prints the
// line instead of the book's English paragraph, and falls back to the book's text for a
// name with no line yet; an action's line already names its check, so the check is not
// printed twice.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { PrintData, RoleCard, ShipSummary } from '../packages/protocol/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { roleCards, shipActionCards, stationSummaryKey, summarizeActions, summarizeCards } from '../apps/server/src/roles.js';
import { loadDeployments } from '../apps/server/src/deployments.js';
import { loadShips } from '../apps/server/src/ships.js';
import { loadSummaries } from '../apps/server/src/glossary.js';
import { start, type Server } from '../apps/server/src/index.js';
import { StationSheet } from '../apps/web/src/StationSheets.js';

const root = join(import.meta.dirname, '..');
const FROZEN = join(import.meta.dirname, 'fixtures');
const compendium = loadCompendium({ root });
const ship = loadShips(join(FROZEN, 'ships'), compendium).summaries['mandrivna-zorya'] as ShipSummary;
const deployments = loadDeployments(join(FROZEN, 'characters', 'deployments'));
const names = { 'sandra-vong': 'Сандра Вонг' };
const bare = roleCards(compendium, ship.crew, deployments.byCharacter, names);
const { summaries, problem } = loadSummaries(join(root, 'state'));
const cards = summarizeCards(bare, summaries);
const actions = summarizeActions(shipActionCards(compendium), summaries);
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/\s+/g, ' ');
const sheet = (card: RoleCard, list = actions): string => text(renderToStaticMarkup(createElement(StationSheet, {
  card, actions: list, ship, sheet: undefined, glossary: {}, mode: 'both' as const, session: 1, printedAt: new Date(2026, 11, 10),
})));

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

describe('F-146 станції корабля: короткі описи українською', () => {
  it('кожна здібність станції, прийом, авантюра й дія бою, що є в партії, має рядок українською', () => {
    expect(problem).toBeNull();
    const missing: string[] = [];
    for (const card of bare) {
      for (const f of card.rankFeatures) if (summaries[stationSummaryKey('feature', f.name)] === undefined) missing.push(`feature ${f.name}`);
      for (const t of card.techniques) if (summaries[stationSummaryKey('technique', t.name)] === undefined) missing.push(`technique ${t.name}`);
      for (const v of card.ventures) if (summaries[stationSummaryKey('venture', v.name)] === undefined) missing.push(`venture ${v.name}`);
    }
    for (const a of shipActionCards(compendium)) if (summaries[stationSummaryKey('ship-action', a.name)] === undefined) missing.push(`ship-action ${a.name}`);
    expect(missing, 'без рядка ці назви друкуються англійською').toEqual([]);
    expect(stationSummaryKey('technique', 'Hacked Communications')).toBe('technique.hacked-communications');
  });

  it('аркуш Сандри: Hacked Communications і Disarming Shot — українською, без англійського абзацу', () => {
    const operator = cards.find((c) => c.deployment === 'Operator') as RoleCard;
    const t = sheet(operator);
    expect(t).toContain('Hacked Communications Кубик живлення: Comms Дія, кубик живлення: вибрані кораблі в 600 фт кидають сейв Мудрості');
    expect(t).toContain('Disarming Shot Кубик живлення: Sensors Дія, кубик живлення — до наступної атаки корабля');
    expect(t).not.toContain('As an action, you may expend a power die');
    expect(t, 'головна дія — теж українською').toContain('Головна дія — Detect');
    expect(t).toContain('Шукаєш щось: майстер просить Мудрість (Scan) чи Інтелект (Probe).');
  });

  it('у короткому переліку дій перевірка не повторюється двічі — рядок її вже називає', () => {
    const operator = cards.find((c) => c.deployment === 'Operator') as RoleCard;
    const t = sheet(operator);
    expect(t).toContain('Interfere — Заважаєш цілі в 1000 фт');
    expect(t).not.toContain('Interfere · Charisma (Interfere)');
  });

  it('назва без рядка не зникає: друкується текст книги, як раніше', () => {
    const operator = bare.find((c) => c.deployment === 'Operator') as RoleCard;
    const t = sheet(operator, shipActionCards(compendium));
    expect(t).toContain('As an action, you may expend a power die');
    expect(t).toContain('Interfere · Charisma (Interfere)');
  });

  it('сервер роздає картки для паперу разом із рядками', async () => {
    const events = mkdtempSync(join(tmpdir(), 'holotable-f146-'));
    server = await start(0, {
      eventsDir: events, charactersDir: join(FROZEN, 'characters', 'source-exports'), repoDir: events,
      stateDir: join(root, 'state'), shipsDir: join(FROZEN, 'ships'),
    });
    const data = await (await fetch(`http://127.0.0.1:${server.port}/sheets.json`)).json() as PrintData;
    const operator = data.roles?.find((c) => c.deployment === 'Operator');
    expect(operator?.techniques.find((t) => t.name === 'Hacked Communications')?.summary).toContain('600 фт');
    expect(data.shipActions?.find((a) => a.name === 'Patch')?.summary).toContain('кубиком корпусу');
  });
});
