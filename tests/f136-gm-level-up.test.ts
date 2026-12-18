// Test for F-136. The GM raises a level from the GM's screen.
//
// The owner's check: raise Alister a level from your screen — 4 → 5; hit points, powers
// and points recomputed, on his phone too. So: the plan names every choice the level takes
// (the hit die, new powers up to the right level, maneuvers, the improvement and the
// archetype at the levels that give them); confirm stays shut and says what is missing;
// the level goes into the sw5e.com sheet as one log line with every field it touches;
// the engine then reads level 5 from the file; one undo takes the whole level back.
import { describe, it, expect, afterEach } from 'vitest';
import { cpSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { levelUpMissing, type FromServer, type LevelUpChoice, type LevelUpPlan, type RawEvent, type SheetSummary } from '../packages/protocol/src/index.js';
import type { RawCharacter } from '../packages/schema/src/rawCharacter.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { Log } from '../apps/server/src/log.js';
import { levelUpChanges, planFor, undoRaw, writeRaw } from '../apps/server/src/rawWrites.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { start, type Server } from '../apps/server/src/index.js';
import { LevelUpForm } from '../apps/web/src/LevelUp.js';
import { Card } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const FROZEN = join(import.meta.dirname, 'fixtures', 'characters');
const compendium = loadCompendium({ root });
const GM = { kind: 'gm' as const, id: 'test' };
const raw = (slug: string): RawCharacter =>
  JSON.parse(readFileSync(join(FROZEN, 'source-exports', `${slug}.json`), 'utf8')) as RawCharacter;
const plan = (r: RawCharacter): LevelUpPlan => planFor(r, compendium, 0) as unknown as LevelUpPlan;
const atLevel = (slug: string, levels: number, extra: Partial<RawCharacter['classes'][number]> = {}): RawCharacter => {
  const r = raw(slug);
  r.classes[0] = { ...r.classes[0], levels, ...extra } as RawCharacter['classes'][number];
  return r;
};
const term = (_: string, english: string): string => english;
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/\s+/g, ' ');
function copy(): { dir: string; exports: string; events: string } {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f136-'));
  cpSync(FROZEN, join(dir, 'characters'), { recursive: true });
  return { dir, exports: join(dir, 'characters', 'source-exports'), events: join(dir, 'events') };
}
const ALISTER_5: LevelUpChoice = { kind: 'level-up', classIndex: 0, hitPoints: 6, powers: ['Force Jump', 'Slow'] };

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

describe('F-136 майстер піднімає рівень сам', () => {
  it('план називає всі вибори рівня: кубик, нові сили до потрібного рівня, маневри', () => {
    const alister = plan(raw('alister'));
    expect(alister.gain.level).toBe(5);
    expect(alister.gain.hitDie).toEqual({ faces: 8, average: 5 });
    expect(alister.powers).toMatchObject({ kind: 'force', source: 'Sentinel', where: 'class', count: 2, maxLevel: 2 });
    expect(alister.powers?.options.every((p) => p.level <= 2), 'не вище 2 рівня').toBe(true);
    expect(alister.powers?.options.some((p) => p.name === 'Heal'), 'відомої сили немає серед нових').toBe(false);
    expect(alister.improvement).toBe(false);
    expect(alister.archetypes).toBeNull();
    expect(plan(raw('nigra-4')).powers).toMatchObject({ kind: 'tech', where: 'archetype', count: 1 });
    expect(plan(raw('krinzh-dor')).maneuvers?.count).toBe(1);
    expect(plan(raw('krinzh-dor')).powers).toBeNull();
  });

  it('приріст на 4 рівні й архетип на 3 — у плані; узяті риси не пропонуються вдруге', () => {
    const fourth = plan(atLevel('alister', 3, { abilityScoreImprovements: [] }));
    expect(fourth.improvement).toBe(true);
    expect(fourth.feats.length).toBeGreaterThan(50);
    expect(plan(raw('anam-melekh')).feats, 'на 5 рівні рис не дають').toEqual([]);
    const anamAt3 = plan(atLevel('anam-melekh', 3));
    expect(anamAt3.feats.map((f) => f.name), 'Weapon Expert узято з передісторії').not.toContain('Weapon Expert');
    const young = atLevel('alister', 2);
    delete young.classes[0]?.archetype;
    const third = plan(young);
    expect(third.archetypes).toContain('Path of Ethereality');
  });

  it('«Підтвердити» каже, чого бракує, — і мовчить, коли все вибрано', () => {
    const p = plan(raw('alister'));
    expect(levelUpMissing(p, { kind: 'level-up', classIndex: 0, hitPoints: 0 })).toEqual([
      'ХП: впиши, що випало на d8 (від 1 до 8), або візьми середнє',
      'сили: вибери 2, вибрано 0',
    ]);
    expect(levelUpMissing(p, { ...ALISTER_5, hitPoints: 9 })[0]).toContain('від 1 до 8');
    expect(levelUpMissing(p, { ...ALISTER_5, powers: ['Heal', 'Slow'] })).toContain('сили: «Heal» — не з доступних');
    expect(levelUpMissing(p, { ...ALISTER_5, improvement: { feat: 'Tough' } })).toContain('цей рівень приросту не дає');
    expect(levelUpMissing(p, ALISTER_5)).toEqual([]);
    const fourth = plan(atLevel('alister', 3, { abilityScoreImprovements: [] }));
    const base = { kind: 'level-up' as const, classIndex: 0, hitPoints: 5, powers: fourth.powers === null ? [] : fourth.powers.options.slice(0, fourth.powers.count).map((o) => o.name) };
    expect(levelUpMissing(fourth, base)).toContain('приріст: дві характеристики по +1, одна +2 — або риса');
    expect(levelUpMissing(fourth, { ...base, improvement: { abilities: { Dexterity: 3 } } })).toContain('приріст: рівно +2 разом — дві характеристики по +1 або одна +2');
    expect(levelUpMissing(fourth, { ...base, improvement: { abilities: { Dexterity: 1, Wisdom: 1 } } })).toEqual([]);
  });

  it('рівень лягає в поля sw5e.com одним записом: рівень, кидок ХП, сили, мінус нерозподілений', () => {
    const r = raw('alister');
    const built = levelUpChanges(r, compendium, ALISTER_5);
    if ('refused' in built) throw new Error(built.refused);
    expect(built.changes).toEqual([
      { path: ['classes', 0, 'levels'], from: 4, to: 5 },
      { path: ['classes', 0, 'hitPoints'], from: [3, 2, 5], to: [3, 2, 5, 6] },
      { path: ['classes', 0, 'forcePowers'], from: r.classes[0]?.forcePowers, to: [...(r.classes[0]?.forcePowers ?? []), 'Force Jump', 'Slow'] },
      { path: ['currentStats', 'unspentLevels'], from: 1, to: 0 },
    ]);
    expect(built.text).toBe('рівень Sentinel 4 → 5: ХП 6 · сили: Force Jump, Slow');
    const nigra = plan(raw('nigra-4'));
    const tech = levelUpChanges(raw('nigra-4'), compendium, { kind: 'level-up', classIndex: 0, hitPoints: 5, powers: [nigra.powers?.options[0]?.name as string] });
    if ('refused' in tech) throw new Error(tech.refused);
    expect(tech.changes.map((c) => c.path.join('.'))).toContain('classes.0.archetype.techPowers');
    const feat = levelUpChanges(atLevel('alister', 3, { abilityScoreImprovements: [] }), compendium, {
      kind: 'level-up', classIndex: 0, hitPoints: 5, improvement: { abilities: { Dexterity: 1, Wisdom: 1 } },
      powers: plan(atLevel('alister', 3, { abilityScoreImprovements: [] })).powers?.options.slice(0, 2).map((o) => o.name) as string[],
    });
    if ('refused' in feat) throw new Error(feat.refused);
    expect(feat.changes.find((c) => c.path.join('.') === 'classes.0.abilityScoreImprovements')?.to).toEqual([
      { type: 'Ability Score Improvement', abilitiesIncreased: [{ name: 'Dexterity', value: 1 }, { name: 'Wisdom', value: 1 }] },
    ]);
    expect(levelUpChanges(r, compendium, { ...ALISTER_5, powers: [] })).toMatchObject({ refused: expect.stringContaining('сили: вибери 2') });
  });

  it('після запису рушій читає 5 рівень із файла: ХП, бонус, поінти; один відкат повертає все', () => {
    const { exports, events } = copy();
    const before = computeSummaries(root, exports)['alister'] as SheetSummary;
    const original = readFileSync(join(exports, 'alister.json'), 'utf8');
    const built = levelUpChanges(raw('alister'), compendium, ALISTER_5);
    if ('refused' in built) throw new Error(built.refused);
    const log = new Log(events, 1);
    const event = writeRaw(exports, log, 'alister', built.changes, built.text, GM) as RawEvent;
    const after = computeSummaries(root, exports)['alister'] as SheetSummary;
    expect(after.classes?.[0]?.levels).toBe(5);
    expect(after.proficiencyBonus).toBe(3);
    // 6 on the die plus Constitution +2.
    expect(after.maxHitPoints).toBe(before.maxHitPoints + 6 + 2);
    expect(after.details.casting[0]?.points, 'поінти сили за таблицею 5 рівня').toBeGreaterThan(before.details.casting[0]?.points ?? 0);
    expect(after.choices?.some((g) => g.kind === 'unspent-level'), 'нерозподілений рівень витрачено').toBe(false);
    expect(log.read().raws, 'увесь рівень — один рядок').toHaveLength(1);
    undoRaw(exports, log, [event], event.id, GM);
    expect(readFileSync(join(exports, 'alister.json'), 'utf8')).toBe(original);
  });

  it('сервер: майстер підтверджує — 5 рівень на всіх екранах; неповний вибір — відмова словами', async () => {
    const { exports, events, dir } = copy();
    server = await start(0, { eventsDir: events, charactersDir: exports, repoDir: dir, stateDir: join(root, 'state'), shipsDir: join(import.meta.dirname, 'fixtures', 'ships') });
    const port = server.port;
    const api = await (await fetch(`http://127.0.0.1:${port}/api/level?who=alister&class=0`)).json() as { plan: LevelUpPlan; unspent: number };
    expect(api.plan.powers?.count).toBe(2);
    expect(api.unspent).toBe(1);
    expect((await fetch(`http://127.0.0.1:${port}/api/level?who=nobody`)).status).toBe(404);
    const { default: WebSocket } = await import('ws');
    const open = async (hello: object): Promise<FromServer[]> => {
      const socket = new WebSocket(`ws://127.0.0.1:${port}`);
      const got: FromServer[] = [];
      socket.on('message', (data) => got.push(JSON.parse(String(data)) as FromServer));
      await new Promise((r) => socket.on('open', r));
      socket.send(JSON.stringify(hello));
      await new Promise((r) => setTimeout(r, 300));
      (got as unknown as { send: (m: unknown) => void }).send = (m) => socket.send(JSON.stringify(m));
      return got;
    };
    const phone = await open({ type: 'hello', role: 'player', character: 'alister' });
    const gm = await open({ type: 'hello', role: 'gm' });
    const send = (gm as unknown as { send: (m: unknown) => void }).send;
    send({ type: 'raw-choice', character: 'alister', choice: { ...ALISTER_5, powers: ['Slow'] } });
    await new Promise((r) => setTimeout(r, 300));
    expect(gm.some((m) => m.type === 'refused' && m.reason.includes('сили: вибери 2, вибрано 1'))).toBe(true);
    send({ type: 'raw-choice', character: 'alister', choice: ALISTER_5 });
    await new Promise((r) => setTimeout(r, 400));
    const onPhone = (phone.filter((m) => m.type === 'sheets').at(-1) as { sheets: Record<string, SheetSummary> }).sheets['alister'];
    expect(onPhone?.classes?.[0]?.levels, 'і на телефоні Алістера').toBe(5);
    const notes = gm.filter((m) => m.type === 'raw-notes').at(-1) as { notes: { text: string }[] };
    expect(notes.notes.at(-1)?.text).toBe('рівень Sentinel 4 → 5: ХП 6 · сили: Force Jump, Slow');
  });

  it('екран: усі вибори рівня, «Підтвердити» сіре з переліком того, чого бракує', () => {
    const p = plan(raw('alister'));
    const empty = renderToStaticMarkup(createElement(LevelUpForm, { plan: p, name: 'Алістер', term, confirm: () => undefined }));
    const t = text(empty);
    expect(t).toContain('Алістер: Sentinel 4 → 5');
    expect(t).toContain('Хіти: кубик d8');
    expect(t).toContain('взяти середнє (5)');
    expect(t).toContain('Нові сили: вибрано 0 з 2');
    expect(t).toContain('Extra Attack');
    expect(t).toContain('Бракує: сили: вибери 2, вибрано 0');
    expect(empty).toMatch(/<button type="button" disabled="">Підтвердити: Алістер → 5 рівень/);
    const ready = renderToStaticMarkup(createElement(LevelUpForm, { plan: p, name: 'Алістер', term, confirm: () => undefined, initial: ALISTER_5 }));
    expect(ready).not.toContain('Бракує');
    expect(ready).toMatch(/<button type="button">Підтвердити: Алістер → 5 рівень/);
  });

  it('на карточці майстра — «Підняти рівень», що веде на екран рівня', () => {
    const sheets = computeSummaries(root, join(FROZEN, 'source-exports'));
    const withWrite = renderToStaticMarkup(createElement(Card, { slug: 'alister', state: {}, sheet: sheets['alister'], writeChoice: () => undefined }));
    expect(withWrite).toContain('href="/?as=gm&amp;view=level&amp;who=alister"');
    expect(text(withWrite)).toContain('Підняти рівень є нерозподілений рівень');
    const readOnly = renderToStaticMarkup(createElement(Card, { slug: 'alister', state: {}, sheet: sheets['alister'] }));
    expect(readOnly, 'без права писати — без кнопки').not.toContain('view=level');
  });
});
