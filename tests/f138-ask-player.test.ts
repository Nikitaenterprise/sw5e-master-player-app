// Test for F-138. Gaps of past levels: "ask the player".
//
// The owner's check: press "ask" by Nigra's species increase → on her phone exactly that
// question → she chose → the warning is gone, the ability went up. So: a gap the app can
// write gets an "ask" button; the question reaches only that character's phone; the
// answer is written into the sheet (the species' own field, or — for a feat, which
// sw5e.com has no field for — our own namespace); the engine reads it, the gap and the
// warning are gone; a question survives a restart; only the GM asks, only that player
// answers, only with an option the question offered.
import { describe, it, expect, afterEach } from 'vitest';
import { cpSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { FromServer, Question, SheetSummary } from '../packages/protocol/src/index.js';
import type { RawCharacter } from '../packages/schema/src/rawCharacter.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { choiceGaps, computeSheet } from '../packages/engine/src/index.js';
import { featChanges } from '../apps/server/src/rawWrites.js';
import { start, type Server } from '../apps/server/src/index.js';
import { ChoiceGaps, PhoneQuestions } from '../apps/web/src/Levels.js';

const root = join(import.meta.dirname, '..');
const FROZEN = join(import.meta.dirname, 'fixtures', 'characters');
const compendium = loadCompendium({ root });
const raw = (slug: string): RawCharacter =>
  JSON.parse(readFileSync(join(FROZEN, 'source-exports', `${slug}.json`), 'utf8')) as RawCharacter;
const gaps = (r: RawCharacter): ReturnType<typeof choiceGaps> => choiceGaps(r, compendium, computeSheet(r, compendium).pendingChoices);
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
function copy(): { dir: string; exports: string; events: string } {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f138-'));
  cpSync(FROZEN, join(dir, 'characters'), { recursive: true });
  return { dir, exports: join(dir, 'characters', 'source-exports'), events: join(dir, 'events') };
}
const tick = (ms = 350): Promise<void> => new Promise((r) => setTimeout(r, ms));

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

describe('F-138 пробіли минулих рівнів: «запитати гравця»', () => {
  it('приріст риси — у нашому просторі імен; рушій його читає, і пробіл зникає', () => {
    const anam = raw('anam-melekh');
    const before = computeSheet(anam, compendium);
    expect(gaps(anam).find((g) => g.text.includes('Weapon Expert'))?.write)
      .toEqual({ kind: 'feat-ability', feat: 'Weapon Expert', abilities: ['Strength', 'Dexterity', 'Constitution'] });
    expect(gaps(raw('sandra-vong')).find((g) => g.text.includes('Crafter'))?.write?.abilities, 'Crafter — будь-яка з шести').toHaveLength(6);
    const chosen = { ...anam, holotable: { version: 1, featIncreases: { 'Weapon Expert': 'Constitution' as const } } };
    const after = computeSheet(chosen, compendium);
    expect(after.abilities.Constitution.score).toBe(before.abilities.Constitution.score + 1);
    expect(gaps(chosen).some((g) => g.text.includes('Weapon Expert'))).toBe(false);
    expect(after.warnings.some((w) => w.includes('Weapon Expert'))).toBe(false);
    const wrong = { ...anam, holotable: { version: 1, featIncreases: { 'Weapon Expert': 'Charisma' as const } } };
    expect(gaps(wrong).some((g) => g.text.includes('Weapon Expert')), 'варіант, якого риса не дає, не рахується').toBe(true);
  });

  it('запис приросту риси: holotable з версією, решта листа та сама; чужого не пише', () => {
    const anam = raw('anam-melekh');
    const made = featChanges(anam, compendium, 'Weapon Expert', 'Strength');
    if ('refused' in made) throw new Error(made.refused);
    expect(made.changes).toEqual([{ path: ['holotable'], from: undefined, to: { version: 1, featIncreases: { 'Weapon Expert': 'Strength' } } }]);
    expect(made.text).toBe('приріст риси Weapon Expert: +1 Сила');
    expect(featChanges(anam, compendium, 'Weapon Expert', 'Charisma')).toEqual({ refused: 'риса «Weapon Expert» не дає вибору «Харизма»' });
    expect(featChanges(anam, compendium, 'Tough', 'Strength')).toEqual({ refused: 'риси «Tough» у персонажа немає' });
    const already = { ...anam, holotable: { version: 1, featIncreases: { 'Weapon Expert': 'Strength' as const } } };
    expect(featChanges(already, compendium, 'Weapon Expert', 'Dexterity')).toEqual({ refused: 'цей приріст уже вибрано' });
  });

  it('за столом: майстер питає Нигру → питання лише на її телефоні → вибрала → пробіл зник, Мудрість виросла', async () => {
    const { exports, events, dir } = copy();
    const options = { eventsDir: events, charactersDir: exports, repoDir: dir, stateDir: join(root, 'state'), shipsDir: join(import.meta.dirname, 'fixtures', 'ships') };
    server = await start(0, options);
    const { default: WebSocket } = await import('ws');
    const open = async (role: 'gm' | 'player', character?: string): Promise<{ got: FromServer[]; send: (m: unknown) => void; close: () => void; questions: () => Question[] }> => {
      const socket = new WebSocket(`ws://127.0.0.1:${(server as Server).port}`);
      const got: FromServer[] = [];
      socket.on('message', (data) => got.push(JSON.parse(String(data)) as FromServer));
      await new Promise((r) => socket.on('open', r));
      socket.send(JSON.stringify({ type: 'hello', role, ...(character === undefined ? {} : { character }) }));
      await tick(300);
      return {
        got, send: (m) => socket.send(JSON.stringify(m)), close: () => socket.close(),
        questions: () => (got.filter((m) => m.type === 'questions').at(-1) as { questions: Question[] } | undefined)?.questions ?? [],
      };
    };
    const gm = await open('gm');
    const nigra = await open('player', 'nigra-4');
    const anam = await open('player', 'anam-melekh');
    const gap = 'не вибрано приріст: вид «Mon Calamari»';

    nigra.send({ type: 'ask', character: 'nigra-4', gap });
    await tick();
    expect(nigra.got.some((m) => m.type === 'refused' && m.reason === 'питає майстер')).toBe(true);
    gm.send({ type: 'ask', character: 'nigra-4', gap: 'вигаданий пробіл' });
    await tick();
    expect(gm.got.some((m) => m.type === 'refused' && m.reason.includes('такого пробілу немає'))).toBe(true);

    gm.send({ type: 'ask', character: 'nigra-4', gap });
    await tick();
    expect(nigra.questions().map((q) => q.text)).toEqual([gap]);
    expect(nigra.questions()[0]?.write.abilities).toEqual(['Intelligence', 'Wisdom']);
    expect(anam.questions(), 'чужого питання не видно').toEqual([]);
    expect(gm.questions()).toHaveLength(1);
    gm.send({ type: 'ask', character: 'nigra-4', gap });
    await tick();
    expect(gm.got.some((m) => m.type === 'refused' && m.reason.includes('вже спитано'))).toBe(true);

    const id = nigra.questions()[0]?.id;
    anam.send({ type: 'answer', question: id, ability: 'Wisdom' });
    nigra.send({ type: 'answer', question: id, ability: 'Strength' });
    await tick();
    expect(anam.got.some((m) => m.type === 'refused' && m.reason === 'такого питання тобі немає')).toBe(true);
    expect(nigra.got.some((m) => m.type === 'refused' && m.reason === 'такого варіанта в питанні немає')).toBe(true);

    nigra.send({ type: 'answer', question: id, ability: 'Wisdom' });
    await tick(500);
    const sheet = (nigra.got.filter((m) => m.type === 'sheets').at(-1) as { sheets: Record<string, SheetSummary> }).sheets['nigra-4'];
    expect(sheet?.choices?.some((g) => g.text === gap), 'пробіл зник').toBe(false);
    expect(sheet?.warnings.some((w) => w.includes('Mon Calamari')), 'попередження зникло').toBe(false);
    expect(nigra.questions(), 'питання закрите').toEqual([]);
    expect(JSON.parse(readFileSync(join(exports, 'nigra-4.json'), 'utf8')).species.abilityScoreImprovement).toEqual({ Charisma: 2, Wisdom: 1 });

    // A feat's question survives a restart.
    gm.send({ type: 'ask', character: 'anam-melekh', gap: 'не вибрано приріст: риса «Weapon Expert»' });
    await tick();
    for (const s of [gm, nigra, anam]) s.close();
    await server.close();
    server = await start(0, options);
    const anamAgain = await open('player', 'anam-melekh');
    const q = anamAgain.questions();
    expect(q.map((x) => x.text), 'питання дочекалось перезапуску').toEqual(['не вибрано приріст: риса «Weapon Expert»']);
    anamAgain.send({ type: 'answer', question: q[0]?.id, ability: 'Strength' });
    await tick(500);
    expect(JSON.parse(readFileSync(join(exports, 'anam-melekh.json'), 'utf8')).holotable).toEqual({ version: 1, featIncreases: { 'Weapon Expert': 'Strength' } });
    anamAgain.close();
  }, 40_000);

  it('екрани: у майстра «запитати гравця» й «спитано»; на телефоні — питання з варіантами', () => {
    const list = gaps(raw('nigra-4'));
    const chips = renderToStaticMarkup(createElement(ChoiceGaps, { gaps: list, ask: () => undefined }));
    expect(chips.match(/запитати гравця/g), 'і біля рівня, і біля приросту виду').toHaveLength(2);
    const waiting = text(renderToStaticMarkup(createElement(ChoiceGaps, { gaps: list, ask: () => undefined, asked: ['не вибрано приріст: вид «Mon Calamari»'] })));
    expect(waiting).toContain('Спитано на телефоні — чекаємо відповіді.');
    const phone = text(renderToStaticMarkup(createElement(PhoneQuestions, {
      answer: () => undefined,
      questions: [{ id: 'q', character: 'nigra-4', text: 'не вибрано приріст: вид «Mon Calamari»', choose: 'куди піде +1', write: { kind: 'species-ability', abilities: ['Intelligence', 'Wisdom'] } }],
    })));
    expect(phone).toContain('Майстер питає');
    expect(phone).toContain('Приріст від: вид «Mon Calamari». Вибери, куди піде +1.');
    expect(phone).toContain('+1 Інтелект');
    expect(phone).toContain('+1 Мудрість');
  });
});
