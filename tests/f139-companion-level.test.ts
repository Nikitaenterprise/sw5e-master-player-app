// Test for F-139. The companion's level: BOBR-1488, Nigra's droid.
//
// The owner's check: raise Nigra's level → the app offers to fill in the droid too. So:
// the book's companion table says what each level asks (the hit die always, an increase at
// 4, the companion class at 3, a trait at 5); a level written on the owner's own sheet stays
// the owner's word and grows one at a time up to the owner's; a companion without it only
// owes rolls; the level goes into the companion's own file the F-135 way, a hand-written
// maximum HP grows with it instead of freezing; levels the app cannot fill yet are said
// out loud; the card and the owner's level page lead to it.
import { describe, it, expect, afterEach } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { companionLevelMissing, type CompanionLevelPlan, type CompanionSummary, type FromServer } from '../packages/protocol/src/index.js';
import type { RawCompanion } from '../packages/engine/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { companionLevelChanges, companionPlanFor } from '../apps/server/src/rawWrites.js';
import { computeCompanions, computeSummaries } from '../apps/server/src/sheets.js';
import { start, type Server } from '../apps/server/src/index.js';
import { CompanionLevelForm } from '../apps/web/src/LevelUp.js';
import { Card } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const FROZEN = join(import.meta.dirname, 'fixtures', 'characters');
const compendium = loadCompendium({ root });
const droid = (): RawCompanion => JSON.parse(readFileSync(join(FROZEN, 'companions', 'nigra-4-droid.json'), 'utf8')) as RawCompanion;
const plan = (raw: RawCompanion, owner = 4): CompanionLevelPlan | null => companionPlanFor(raw, owner, 'Нигра 4', compendium) as CompanionLevelPlan | null;
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
function copy(): { dir: string; exports: string; companions: string; events: string } {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f139-'));
  cpSync(FROZEN, join(dir, 'characters'), { recursive: true });
  return { dir, exports: join(dir, 'characters', 'source-exports'), companions: join(dir, 'characters', 'companions'), events: join(dir, 'events') };
}
const tick = (ms = 400): Promise<void> => new Promise((r) => setTimeout(r, ms));

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

describe('F-139 рівень компаньйона (дроїда)', () => {
  it('таблиця компаньйона: 2 — Helpful і кубик d4; 3 — клас; 4 — приріст; до рівня господаря й не далі', () => {
    const two = plan(droid());
    expect(two).toMatchObject({ level: 2, mode: 'override', ownerLevel: 4, hitDie: { faces: 4, average: 3 }, features: ['Helpful'], improvement: false, companionClass: false, trait: false, unsupported: [] });
    expect(plan({ ...droid(), levelOverride: 2 })).toMatchObject({ level: 3, companionClass: true, features: ['Companion Class'] });
    expect(plan({ ...droid(), levelOverride: 3 })).toMatchObject({ level: 4, improvement: true });
    expect(plan({ ...droid(), levelOverride: 4 }), 'дроїд не обганяє Нигру').toBeNull();
    expect(plan({ ...droid(), levelOverride: 4 }, 5)?.trait, 'на 5 — нова риса').toBe(true);
    expect(plan({ ...droid(), levelOverride: 5 }, 6)?.unsupported, 'на 6 — експертиза, якої застосунок ще не пише').toEqual(['експертиза']);
    expect(plan({ ...droid(), levelOverride: 4 }, 5)?.traitHints).toContain('Alarm Protocol');
  });

  it('без рівня в листі дроїд росте разом із господарем — просять лише бракуючі кидки', () => {
    const follows = { ...droid(), levelOverride: null, hitPointsMaximumOverride: null };
    expect(plan(follows)).toMatchObject({ level: 2, mode: 'owner', improvement: false, unsupported: [] });
    expect(plan({ ...follows, hitPointRolls: [2, 3, 4] }), 'усі кидки є — нічого').toBeNull();
  });

  it('«Підтвердити» каже, чого бракує; рівень, якого застосунок не вміє, — чесно заблоковано', () => {
    const p = plan(droid()) as CompanionLevelPlan;
    expect(companionLevelMissing(p, { kind: 'companion-level', hitPoints: 0 })).toEqual(['ХП: впиши, що випало на d4 (від 1 до 4), або візьми середнє']);
    expect(companionLevelMissing(p, { kind: 'companion-level', hitPoints: 3 })).toEqual([]);
    const four = plan({ ...droid(), levelOverride: 3 }) as CompanionLevelPlan;
    expect(companionLevelMissing(four, { kind: 'companion-level', hitPoints: 3 })).toContain('приріст: рівно +2 разом — дві характеристики по +1 або одна +2');
    const six = plan({ ...droid(), levelOverride: 5 }, 6) as CompanionLevelPlan;
    expect(companionLevelMissing(six, { kind: 'companion-level', hitPoints: 3 })[0]).toBe('експертиза: застосунок ще не вміє — впиши в лист дроїда руками');
  });

  it('рівень лягає в лист дроїда: рівень, кидок, і максимум ХП з листа росте на кидок + Статуру', () => {
    const made = companionLevelChanges(droid(), 4, 'Нигра 4', compendium, { kind: 'companion-level', hitPoints: 3 });
    if ('refused' in made) throw new Error(made.refused);
    expect(made.changes).toEqual([
      { path: ['levelOverride'], from: 1, to: 2 },
      { path: ['hitPointRolls'], from: [], to: [3] },
      // Constitution 12: +1.
      { path: ['hitPointsMaximumOverride'], from: 6, to: 10 },
    ]);
    expect(made.text).toBe('BOBR-1488: рівень 1 → 2 · ХП 3 · максимум ХП із листа 6 → 10');
    const four = companionLevelChanges({ ...droid(), levelOverride: 3 }, 4, 'Нигра 4', compendium, {
      kind: 'companion-level', hitPoints: 2, improvement: { abilities: { Dexterity: 1, Intelligence: 1 } },
    });
    if ('refused' in four) throw new Error(four.refused);
    expect(four.changes.find((c) => c.path[0] === 'abilityScoreImprovement')?.to).toEqual({ Dexterity: 1, Intelligence: 1 });
  });

  it('на карточці Нигри — «Рівень BOBR-1488», бо дроїд відстає від господарки', () => {
    const sheets = computeSummaries(root, join(FROZEN, 'source-exports'));
    const companions = computeCompanions(sheets, join(FROZEN, 'companions'));
    const summary = companions['nigra-4-droid'] as CompanionSummary;
    expect(summary).toMatchObject({ level: 1, canLevel: true });
    const card = renderToStaticMarkup(createElement(Card, {
      slug: 'nigra-4', state: {}, sheet: sheets['nigra-4'], writeChoice: () => undefined,
      companion: { summary, state: {}, change: () => undefined },
    }));
    expect(card).toContain('href="/?as=gm&amp;view=level&amp;who=nigra-4-droid&amp;companion=1"');
    expect(text(card)).toContain('Рівень BOBR-1488 рівень 1 — є що заповнити');
  });

  it('екран рівня дроїда: таблиця, кубик, пояснення про рівень з листа', () => {
    const form = text(renderToStaticMarkup(createElement(CompanionLevelForm, {
      plan: plan(droid()) as CompanionLevelPlan, name: 'BOBR-1488', ownerName: 'Нигра 4', confirm: () => undefined,
    })));
    expect(form).toContain('BOBR-1488: рівень 1 → 2');
    expect(form).toContain('Рівень дроїда вписано в його лист руками, і він головніший за правило');
    expect(form).toContain('Helpful');
    expect(form).toContain('Хіти: кубик d4');
    expect(form).toContain('взяти середнє (3)');
  });

  it('сервер: майстер підтверджує — дроїд 2 рівня на всіх екранах, відкат повертає, світло зникло — файл дописано', async () => {
    const { exports, companions, events, dir } = copy();
    const options = { eventsDir: events, charactersDir: exports, repoDir: dir, stateDir: join(root, 'state'), shipsDir: join(import.meta.dirname, 'fixtures', 'ships') };
    server = await start(0, options);
    const port = server.port;
    const api = await (await fetch(`http://127.0.0.1:${port}/api/companion-level?who=nigra-4-droid`)).json() as { plan: CompanionLevelPlan; name: string };
    expect(api.plan.level).toBe(2);
    const { default: WebSocket } = await import('ws');
    const socket = new WebSocket(`ws://127.0.0.1:${port}`);
    const got: FromServer[] = [];
    socket.on('message', (data) => got.push(JSON.parse(String(data)) as FromServer));
    await new Promise((r) => socket.on('open', r));
    socket.send(JSON.stringify({ type: 'hello', role: 'gm' }));
    await tick(300);
    const file = join(companions, 'nigra-4-droid.json');
    const original = readFileSync(file, 'utf8');
    socket.send(JSON.stringify({ type: 'raw-choice', character: 'nigra-4-droid', choice: { kind: 'companion-level', hitPoints: 3 } }));
    await tick();
    const latest = (got.filter((m) => m.type === 'companions').at(-1) as { companions: Record<string, CompanionSummary> }).companions['nigra-4-droid'];
    expect(latest).toMatchObject({ level: 2, maxHitPoints: 10, canLevel: true });
    const notes = (got.filter((m) => m.type === 'raw-notes').at(-1) as { notes: { id: string; text: string }[] }).notes;
    expect(notes.at(-1)?.text).toBe('BOBR-1488: рівень 1 → 2 · ХП 3 · максимум ХП із листа 6 → 10');
    expect((got.filter((m) => m.type === 'raw-notes').at(-1) as { notes: { name?: string }[] }).notes.at(-1)?.name, 'у стрічці — імʼя дроїда, не slug').toBe('BOBR-1488');
    const written = readFileSync(file, 'utf8');

    socket.send(JSON.stringify({ type: 'raw-undo', event: notes.at(-1)?.id }));
    await tick();
    // The droid's file is our own, laid out by hand; the first write lays it out the
    // standard way, so undo gives back the same data, not the same spaces.
    const undone = readFileSync(file, 'utf8');
    expect(JSON.parse(undone), 'відкат повертає лист дроїда').toEqual(JSON.parse(original));
    socket.close();
    await server.close();

    // The log says level 2 was written and taken back; pretend the undo never reached the file.
    writeFileSync(file, written);
    server = await start(0, options);
    expect(readFileSync(file, 'utf8'), 'після старту лист дроїда такий, як каже журнал').toBe(undone);
  }, 30_000);
});
