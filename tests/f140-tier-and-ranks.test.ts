// Test for F-140. The ship's tier and the crew's deployment ranks.
//
// The owner's check: raise the tier of «Мандрівна Зоря» → the hull and its dice grew by
// the book; on the station sheets a new rank. So: the next tier's features and the numbers
// it moves come from the book and the engine (5d8 → 6d8, hull 38 → 45); the tier's
// increase is chosen and written as the ship's own choice; a tier whose choice the app
// cannot make is said out loud; a rank grants the book's count of techniques and ventures
// from the station's own lists; both go into their sheets the F-135 way, each folder with
// its own repair chain, and every screen gets the new numbers without a restart.
import { describe, it, expect, afterEach } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { FromServer, RawEvent, RoleCard, ShipSummary } from '../packages/protocol/src/index.js';
import { shipTierMissing } from '../packages/protocol/src/index.js';
import type { RawShip } from '../packages/schema/src/rawShip.js';
import type { RawDeploymentSheet } from '../packages/schema/src/rawDeployment.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { computeShip } from '../packages/engine/src/ship.js';
import { Log } from '../apps/server/src/log.js';
import { reconcileRaw, writeRaw } from '../apps/server/src/rawWrites.js';
import { rankChanges, rankPlan, tierChanges, tierPlan } from '../apps/server/src/shipLevels.js';
import { demoOptions, start, type Server } from '../apps/server/src/index.js';
import { RankForm, ShipLevelLinks, TierForm } from '../apps/web/src/ShipLevels.js';

const root = join(import.meta.dirname, '..');
const FROZEN = join(import.meta.dirname, 'fixtures', 'characters');
const compendium = loadCompendium({ root });
const zorya = (): RawShip => JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', 'ships', 'mandrivna-zorya.json'), 'utf8')) as RawShip;
const deployments = (slug: string): RawDeploymentSheet => JSON.parse(readFileSync(join(FROZEN, 'deployments', `${slug}.json`), 'utf8')) as RawDeploymentSheet;
const GM = { kind: 'gm' as const, id: 'gm' };
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
function copy(): { dir: string; exports: string; deployments: string; ships: string; events: string } {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f140-'));
  cpSync(FROZEN, join(dir, 'characters'), { recursive: true });
  cpSync(join(import.meta.dirname, 'fixtures', 'ships'), join(dir, 'ships'), { recursive: true });
  return { dir, exports: join(dir, 'characters', 'source-exports'), deployments: join(dir, 'characters', 'deployments'), ships: join(dir, 'ships'), events: join(dir, 'events') };
}
const tick = (ms = 400): Promise<void> => new Promise((r) => setTimeout(r, ms));
const UP = { kind: 'ship-tier' as const, improvement: { abilities: { Dexterity: 1, Wisdom: 1 } } };

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

describe('F-140 тір корабля й ранги посад екіпажу', () => {
  it('тір 0 → 1 за книгою: Evasive Maneuvers, приріст, кубики й корпус — рушієм', () => {
    const plan = tierPlan(zorya(), compendium);
    expect(plan).toMatchObject({ tier: 1, features: ['Evasive Maneuvers'], improvement: true, unsupported: [] });
    expect(plan?.changes).toContainEqual({ label: 'Кубики корпусу', from: '5d8', to: '6d8' });
    expect(plan?.changes).toContainEqual({ label: 'Максимум корпусу', from: '38', to: '45' });
    expect(plan?.changes).toContainEqual({ label: 'Максимум щитів', from: '22', to: '26' });
    expect(tierPlan({ ...zorya(), tier: 1 }, compendium)?.unsupported, 'на 2 — спеціалізація ролі, вибору якої застосунок не пише').toEqual(['Role Specialization']);
    expect(tierPlan({ ...zorya(), tier: 5 }, compendium)).toBeNull();
  });

  it('у лист корабля — лише тір і вибір приросту; рушій читає з нього нові числа', () => {
    const plan = tierPlan(zorya(), compendium);
    if (plan === null) throw new Error('немає плану');
    expect(shipTierMissing(plan, { kind: 'ship-tier' })).toEqual(['приріст: рівно +2 разом — дві характеристики корабля по +1 або одна +2']);
    const made = tierChanges(zorya(), compendium, UP);
    if ('refused' in made) throw new Error(made.refused);
    expect(made.changes).toEqual([
      { path: ['tier'], from: 0, to: 1 },
      { path: ['abilityScoreImprovements'], from: zorya().abilityScoreImprovements, to: [...(zorya().abilityScoreImprovements ?? []), { tier: 1, abilitiesIncreased: [{ name: 'Dexterity', value: 1 }, { name: 'Wisdom', value: 1 }] }] },
    ]);
    expect(made.text).toBe('тір 0 → 1 · +1 Спритність, +1 Мудрість');
    const after = computeShip({ ...zorya(), tier: 1, abilityScoreImprovements: made.changes[1]?.to as NonNullable<RawShip['abilityScoreImprovements']> }, compendium);
    expect(after.hull.max).toBe(45);
    expect(after.abilities.Wisdom.score).toBe(computeShip(zorya(), compendium).abilities.Wisdom.score + 1);
  });

  it('ранг 1 → 2 у навідника: фічі рангу, +1 прийом зі своєї станції, +1 авантюра', () => {
    const plan = rankPlan(deployments('alister'), 'Gunner', compendium);
    expect(plan).toMatchObject({ deployment: 'Gunner', rank: 2, features: ['Gunning Style', 'Improved Critical'] });
    expect(plan?.techniques.count).toBe(1);
    expect(plan?.techniques.options, 'узяті прийоми не пропонуються').not.toContain('Penetrating Shot');
    expect(plan?.ventures.count).toBe(1);
    const technique = plan?.techniques.options[0] as string;
    const venture = plan?.ventures.options[0]?.name as string;
    const made = rankChanges(deployments('alister'), compendium, { kind: 'deployment-rank', deployment: 'Gunner', techniques: [technique], ventures: [venture] });
    if ('refused' in made) throw new Error(made.refused);
    expect(made.changes[0]).toEqual({ path: ['deployments', 0, 'rank'], from: 1, to: 2 });
    expect(made.text).toBe(`Gunner: ранг 1 → 2 · ${technique}, ${venture}`);
    expect(rankChanges(deployments('alister'), compendium, { kind: 'deployment-rank', deployment: 'Gunner', techniques: ['Penetrating Shot'], ventures: [venture] }))
      .toMatchObject({ refused: expect.stringContaining('не з доступних') });
  });

  it('лист посад і лист персонажа мають одне імʼя — ремонт після вимкнення світла не плутає їх', () => {
    const { exports, deployments: deploymentsDir, events } = copy();
    const log = new Log(events, 1);
    const plan = rankPlan(deployments('alister'), 'Gunner', compendium);
    const made = rankChanges(deployments('alister'), compendium, { kind: 'deployment-rank', deployment: 'Gunner', techniques: [plan?.techniques.options[0] as string], ventures: [plan?.ventures.options[0]?.name as string] });
    if ('refused' in made) throw new Error(made.refused);
    const file = join(deploymentsDir, 'alister.json');
    const original = readFileSync(file, 'utf8');
    const line = writeRaw(deploymentsDir, log, 'alister', made.changes, made.text, GM, undefined, 'deployment') as RawEvent;
    expect(line.file).toBe('deployment');
    const written = readFileSync(file, 'utf8');
    const character = readFileSync(join(exports, 'alister.json'), 'utf8');
    writeFileSync(file, original);
    expect(reconcileRaw(exports, log.readAll().raws, 'character'), 'лист персонажа чужий рядок не чіпає').toEqual([]);
    expect(readFileSync(join(exports, 'alister.json'), 'utf8')).toBe(character);
    expect(reconcileRaw(deploymentsDir, log.readAll().raws, 'deployment')).toEqual(['alister: відновлено 1 запис, що не встигли лягти у файл']);
    expect(readFileSync(file, 'utf8')).toBe(written);
  });

  it('сервер: тір — новий корпус на всіх екранах; ранг — новий ранг на картці станції в телефоні; відкат тіра', async () => {
    const { exports, ships, events, dir } = copy();
    server = await start(0, { eventsDir: events, charactersDir: exports, shipsDir: ships, repoDir: dir, stateDir: join(root, 'state') });
    const port = server.port;
    const tierApi = await (await fetch(`http://127.0.0.1:${port}/api/ship-tier?who=mandrivna-zorya`)).json() as { plan: { tier: number } };
    expect(tierApi.plan.tier).toBe(1);
    const rankApi = await (await fetch(`http://127.0.0.1:${port}/api/deployment-rank?who=alister`)).json() as { plans: { rank: number; techniques: { options: string[] }; ventures: { options: { name: string }[] } }[] };
    expect(rankApi.plans[0]?.rank).toBe(2);
    const { default: WebSocket } = await import('ws');
    const open = async (hello: object): Promise<{ got: FromServer[]; send: (m: unknown) => void; close: () => void }> => {
      const socket = new WebSocket(`ws://127.0.0.1:${port}`);
      const got: FromServer[] = [];
      socket.on('message', (data) => got.push(JSON.parse(String(data)) as FromServer));
      await new Promise((r) => socket.on('open', r));
      socket.send(JSON.stringify(hello));
      await tick(300);
      return { got, send: (m) => socket.send(JSON.stringify(m)), close: () => socket.close() };
    };
    const gm = await open({ type: 'hello', role: 'gm' });
    const alister = await open({ type: 'hello', role: 'player', character: 'alister' });
    gm.send({ type: 'raw-choice', character: 'mandrivna-zorya', choice: UP });
    await tick();
    const ship = (gm.got.filter((m) => m.type === 'ships').at(-1) as { ships: Record<string, { summary: ShipSummary }> }).ships['mandrivna-zorya']?.summary;
    expect(ship).toMatchObject({ tier: 1, hull: { max: 45 } });
    expect((alister.got.filter((m) => m.type === 'ships').at(-1) as { ships: Record<string, { summary: ShipSummary }> }).ships['mandrivna-zorya']?.summary.tier, 'і в гравця').toBe(1);
    const notes = (gm.got.filter((m) => m.type === 'raw-notes').at(-1) as { notes: { id: string; text: string; name?: string }[] }).notes;
    expect(notes.at(-1)).toMatchObject({ text: 'тір 0 → 1 · +1 Спритність, +1 Мудрість', name: 'Мандрівна Зоря' });

    const p = rankApi.plans[0];
    gm.send({ type: 'raw-choice', character: 'alister', choice: { kind: 'deployment-rank', deployment: 'Gunner', techniques: [p?.techniques.options[0]], ventures: [p?.ventures.options[0]?.name] } });
    await tick();
    const card = (alister.got.filter((m) => m.type === 'role-card').at(-1) as { card: RoleCard | null }).card;
    expect(card?.rank, 'на картці станції — новий ранг').toBe(2);
    expect(card?.techniques).toHaveLength(3);

    gm.send({ type: 'raw-undo', event: notes.at(-1)?.id });
    await tick();
    const back = (gm.got.filter((m) => m.type === 'ships').at(-1) as { ships: Record<string, { summary: ShipSummary }> }).ships['mandrivna-zorya']?.summary;
    expect(back).toMatchObject({ tier: 0, hull: { max: 38 } });
    expect(JSON.parse(readFileSync(join(ships, 'mandrivna-zorya.json'), 'utf8')).tier).toBe(0);
    gm.close();
    alister.close();
  });

  it('демо пише й корабель у свою копію', () => {
    // A scratch repository of its own, as in F-135: the demo folder is wiped on every call (F-150).
    const repo = mkdtempSync(join(tmpdir(), 'holotable-f140-demo-'));
    const scratchState = join(repo, 'state');
    cpSync(FROZEN, join(scratchState, 'characters'), { recursive: true });
    cpSync(join(import.meta.dirname, 'fixtures', 'ships'), join(scratchState, 'ships'), { recursive: true });
    const options = demoOptions(repo);
    expect(options.shipsDir).toBe(join(repo, '.cache', 'demo', 'ships'));
    expect(readFileSync(join(options.shipsDir as string, 'mandrivna-zorya.json'), 'utf8'), 'копія корабля на місці').toContain('"name"');
  });

  it('екрани: посилання на вкладці корабля, тір і ранг із переліком того, чого бракує', () => {
    const summary = computeShip(zorya(), compendium) as unknown as ShipSummary;
    const links = renderToStaticMarkup(createElement(ShipLevelLinks, {
      slug: 'mandrivna-zorya', summary: { ...summary, crew: [{ character: 'alister', deployment: 'Gunner' }] }, name: () => 'Алістер',
    }));
    expect(links).toContain('href="/?as=gm&amp;view=tier&amp;who=mandrivna-zorya"');
    expect(links).toContain('href="/?as=gm&amp;view=rank&amp;who=alister"');
    const tier = text(renderToStaticMarkup(createElement(TierForm, { plan: tierPlan(zorya(), compendium) as never, name: 'Мандрівна Зоря', confirm: () => undefined })));
    expect(tier).toContain('Мандрівна Зоря: тір 0 → 1');
    expect(tier).toContain('Кубики корпусу: 5d8 → 6d8');
    expect(tier).toContain('Бракує: приріст');
    const rank = text(renderToStaticMarkup(createElement(RankForm, { plan: rankPlan(deployments('alister'), 'Gunner', compendium) as never, name: 'Алістер', confirm: () => undefined })));
    expect(rank).toContain('Алістер: Gunner, ранг 1 → 2');
    expect(rank).toContain('Нові прийоми: вибрано 0 з 1');
    expect(rank).toContain('Бракує: прийоми: вибери 1, вибрано 0');
  });
});
