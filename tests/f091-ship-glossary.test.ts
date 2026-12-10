// Test for F-091. The glossary knows the ship's words.
//
// The owner's check: in the glossary editor find Gunner, write the Ukrainian word, and see
// it next to Gunner on the ship's sheet and in the panel. So: the six stations, the sizes,
// the ship weapons, the stations' techniques and ventures and the actions of a space fight
// are terms the editor lists — the ship's own ones marked as shown on the sheets; a key of
// such a kind can be saved (its kind has a dash in it); and the ship's sheet, the station
// sheets, the seating plan, the GM's panel and the phone's station card show the word.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { parseGlossarySet, termKey, type FromServer, type GlossaryRow, type RoleCard, type ShipSummary } from '../packages/protocol/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { loadShips } from '../apps/server/src/ships.js';
import { loadDeployments } from '../apps/server/src/deployments.js';
import { roleCards, shipActionCards } from '../apps/server/src/roles.js';
import { buildTermCatalog } from '../apps/server/src/termIndex.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { start, type Server } from '../apps/server/src/index.js';
import { ShipSheet } from '../apps/web/src/ShipSheet.js';
import { SeatingChart, StationSheet } from '../apps/web/src/StationSheets.js';
import { crewLine } from '../apps/web/src/Ship.js';
import { KIND_LABELS } from '../apps/web/src/GlossaryEditor.js';

const root = join(import.meta.dirname, '..');
const FROZEN = join(import.meta.dirname, 'fixtures');
const compendium = loadCompendium({ root });
const ship = loadShips(join(FROZEN, 'ships'), compendium).summaries['mandrivna-zorya'] as ShipSummary;
const deployments = loadDeployments(join(FROZEN, 'characters', 'deployments'));
const sheets = computeSummaries(root, join(FROZEN, 'characters', 'source-exports'));
const cards = roleCards(compendium, ship.crew, deployments.byCharacter, { alister: 'Алістер' });
const glossary = { 'deployment.gunner': 'Навідник', 'ship-action.fire': 'Вогонь', 'technique.penetrating-shot': 'Пробивний постріл' };
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

describe('F-091 глосарій: корабельні терміни', () => {
  it('редактор знає слова корабля, а корабельні — позначені як ті, що на листах', () => {
    const ownShip = [
      { kind: 'deployment' as const, name: 'Gunner' },
      { kind: 'starship-weapon' as const, name: 'Laser cannon' },
      { kind: 'technique' as const, name: 'Penetrating Shot' },
    ];
    const catalog = buildTermCatalog(compendium, sheets, [], ownShip);
    for (const [kind, name] of [
      ['deployment', 'Gunner'], ['deployment', 'Technician'], ['starship-size', 'Medium'],
      ['technique', 'Hacked Communications'], ['venture', 'Slippery Pilot'], ['ship-action', 'Regenerate Shields'],
    ] as const) {
      expect(catalog.english.has(termKey(kind, name)), `${kind} ${name}`).toBe(true);
    }
    expect([...catalog.english.values()].some((e) => e.kind === 'starship-weapon'), 'корабельна зброя з книги').toBe(true);
    for (const t of ownShip) expect(catalog.onSheets.has(termKey(t.kind, t.name)), t.name).toBe(true);
    expect(catalog.onSheets.has(termKey('deployment', 'Technician')), 'вільна станція — лише з книги').toBe(false);
    expect(KIND_LABELS.deployment).toBe('посада на кораблі');
    expect(KIND_LABELS['ship-action']).toBe('дія в космічному бою');
  });

  it('слово з видом через дефіс зберігається — раніше ключ відкидався', () => {
    expect(parseGlossarySet({ type: 'glossary-set', key: 'deployment.gunner', value: 'Навідник' })).toEqual({ type: 'glossary-set', key: 'deployment.gunner', value: 'Навідник' });
    expect(parseGlossarySet({ type: 'glossary-set', key: 'ship-action.fire', value: 'Вогонь' })).toMatchObject({ key: 'ship-action.fire' });
    expect(parseGlossarySet({ type: 'glossary-set', key: 'starship-size.medium', value: 'Середній' })).toMatchObject({ key: 'starship-size.medium' });
    expect(typeof parseGlossarySet({ type: 'glossary-set', key: '-x.gunner', value: 'x' })).toBe('string');
  });

  it('«Навідник (Gunner)» на листі корабля, на аркуші станції, на схемі, у панелі майстра', () => {
    const sheet = text(renderToStaticMarkup(createElement(ShipSheet, {
      summary: ship, state: {}, sheets, deployments: deployments.byCharacter, party: {}, glossary, mode: 'both' as const,
      session: 1, printedAt: new Date(2026, 11, 10),
    })));
    expect(sheet).toContain('Навідник (Gunner)');
    const gunner = cards.find((c) => c.deployment === 'Gunner') as RoleCard;
    const station = text(renderToStaticMarkup(createElement(StationSheet, {
      card: gunner, actions: shipActionCards(compendium), ship, sheet: sheets['alister'], glossary, mode: 'both' as const,
      session: 1, printedAt: new Date(2026, 11, 10),
    })));
    expect(station).toContain('Навідник (Gunner) Станція корабля');
    expect(station).toContain('Головна дія — Вогонь (Fire)');
    expect(station).toContain('Пробивний постріл (Penetrating Shot)');
    const seating = text(renderToStaticMarkup(createElement(SeatingChart, {
      cards, ship, glossary, mode: 'both' as const, session: 1, printedAt: new Date(2026, 11, 10),
    })));
    expect(seating).toContain('Навідник (Gunner)');
    const term = (kind: Parameters<typeof termKey>[0], english: string): string => (glossary as Record<string, string>)[termKey(kind, english)] === undefined
      ? english : `${(glossary as Record<string, string>)[termKey(kind, english)]} (${english})`;
    expect(crewLine('alister', 'Gunner', {}, [], term)).toBe('Алістер — Навідник (Gunner)');
  });

  it('сервер: майстер вписує слово — його бачать усі, а рядок у редакторі — серед корабельних', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'holotable-f091-'));
    server = await start(0, {
      eventsDir: join(dir, 'events'), charactersDir: join(FROZEN, 'characters', 'source-exports'), repoDir: dir,
      stateDir: dir, shipsDir: join(FROZEN, 'ships'),
    });
    const { default: WebSocket } = await import('ws');
    const socket = new WebSocket(`ws://127.0.0.1:${server.port}`);
    const got: FromServer[] = [];
    socket.on('message', (data) => got.push(JSON.parse(String(data)) as FromServer));
    await new Promise((r) => socket.on('open', r));
    socket.send(JSON.stringify({ type: 'hello', role: 'gm' }));
    await new Promise((r) => setTimeout(r, 300));
    const index = got.find((m) => m.type === 'glossary-index') as { rows: GlossaryRow[] } | undefined;
    expect(index?.rows.find((r) => r.key === 'deployment.gunner'), 'Gunner — у списку редактора, на листах').toMatchObject({ kind: 'deployment', english: 'Gunner', onSheets: true });
    socket.send(JSON.stringify({ type: 'glossary-set', key: 'deployment.gunner', value: 'Навідник' }));
    await new Promise((r) => setTimeout(r, 300));
    const latest = got.filter((m) => m.type === 'glossary').at(-1) as { terms: Record<string, string> } | undefined;
    expect(latest?.terms['deployment.gunner']).toBe('Навідник');
    expect(got.some((m) => m.type === 'refused'), 'ключ не відкинуто').toBe(false);
    socket.close();
  });
});
