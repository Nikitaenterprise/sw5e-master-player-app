// Test for F-149. A grenade thrown in a fight, and gone afterwards.
//
// Consumables already disappear when used (F-098, F-104), but a grenade gives nobody a
// bonus — it deals damage to enemies, and the homebrew file had no way to say so. Now
// it has, and the throw goes the only way this app allows: the player rolls the dice
// by hand, types the sum, and the GM decides who it caught (ADR 0007). The app rolls
// nothing, reaches nobody and takes nobody's hit points by itself.
import { describe, it, expect, afterEach } from 'vitest';
import WebSocket from 'ws';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import {
  checkHomebrewItem, parseThrowItem,
  type CombatState, type FromServer, type GameEvent, type HomebrewItem, type ThrownItem,
} from '../packages/protocol/src/index.js';
import { homebrewFile } from '../apps/server/src/homebrew.js';
import { start, type Options, type Server } from '../apps/server/src/index.js';
import { CombatBoard, Throwables } from '../apps/web/src/App.js';

const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');

const GRENADE = {
  note: 'кидок по площі',
  consumable: true,
  effects: [],
  throw: { damage: '3d6 energy', save: { ability: 'Dexterity', dc: 15 }, area: 'радіус 6 м' },
};

let server: Server | null = null;
const cleanup: (() => void)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0)) close();
  await server?.close();
  server = null;
});

const until = async (check: () => boolean, ms = 8000): Promise<void> => {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
  expect(check(), 'умова не настала вчасно').toBe(true);
};

/** A table with one grenade in the homebrew file and nothing else changed. */
async function table(): Promise<{ port: number; dir: string }> {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f149-'));
  mkdirSync(join(dir, 'homebrew'));
  writeFileSync(homebrewFile(dir), JSON.stringify({ items: { 'Термальний детонатор': GRENADE } }), 'utf8');
  const options: Options = { eventsDir: dir, charactersDir: CHARACTERS, repoDir: dir, stateDir: dir, sessionNumber: 1 };
  server = await start(0, options);
  return { port: server.port, dir };
}

async function screen(port: number, hello: object) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}`);
  const got: FromServer[] = [];
  socket.on('message', (b) => got.push(JSON.parse(b.toString('utf8')) as FromServer));
  await new Promise((resolve) => socket.on('open', resolve));
  socket.send(JSON.stringify({ type: 'hello', ...hello }));
  await until(() => got.some((m) => m.type === 'homebrew'));
  cleanup.push(() => socket.terminate());
  return {
    got,
    send: (message: object) => socket.send(JSON.stringify(message)),
    combat: (): CombatState | null => {
      const last = [...got].reverse().find((m) => m.type === 'combat');
      return last === undefined || last.type !== 'combat' ? null : last.combat;
    },
    refusals: (): string[] => got.flatMap((m) => (m.type === 'refused' ? [m.reason] : [])),
    notes: (): string[] => got.flatMap((m) => (m.type === 'event' ? [(m as { event: GameEvent }).event.note ?? ''] : [])),
  };
}

describe('F-149 граната в бою', () => {
  it('кидок описується у файлі предмета й перевіряється', () => {
    const checked = checkHomebrewItem('Термальний детонатор', GRENADE);
    expect(typeof checked, 'граната без жодного ефекту — дозволена').not.toBe('string');
    expect(typeof checked === 'string' ? null : checked.throw).toEqual(GRENADE.throw);
    expect(String(checkHomebrewItem('Г', { effects: [], throw: { damage: '' } }))).toContain('шкода кидка');
    expect(String(checkHomebrewItem('Г', { effects: [], throw: { damage: '3d6', save: { ability: 'Спритність', dc: 15 } } })))
      .toContain('характеристика рятівного кидка');
    expect(String(checkHomebrewItem('Г', { effects: [], throw: { damage: '3d6', save: { ability: 'Dexterity', dc: 99 } } })))
      .toContain('DC рятівного кидка');
    expect(checkHomebrewItem('Г', { effects: [] })).toBe('у предмета немає ні ефекту, ні слота, ні кидка');

    expect(parseThrowItem({ type: 'throw-item', character: 'anam-melekh', item: 'Термальний детонатор', total: 14 }))
      .toEqual({ type: 'throw-item', character: 'anam-melekh', item: 'Термальний детонатор', total: 14 });
    expect(parseThrowItem({ type: 'throw-item', character: 'anam-melekh', item: 'Г', total: 2.5 })).toBe('сума мусить бути цілим числом');
  });

  it('живий стіл: кинув — число в майстра, предмета менше, у журналі рядок', async () => {
    const { port } = await table();
    const gm = await screen(port, { role: 'gm' });
    const anam = await screen(port, { role: 'player', character: 'anam-melekh' });
    gm.send({ type: 'combat-start' });
    await until(() => gm.combat() !== null);
    gm.send({ type: 'enemies-add', monster: 'navy-trooper', count: 2 });
    await until(() => (gm.combat()?.order ?? []).filter((f) => f.kind === 'enemy').length === 2, 3000);
    expect(gm.refusals(), 'ворогів додано без відмов').toEqual([]);

    // The grenade is not on anyone's sheet, so the GM hands it over first (F-104).
    gm.send({ type: 'intent', character: 'anam-melekh', changes: { holotableItemsAdded: { 'Термальний детонатор': 2 } }, note: 'дав гранати' });
    await until(() => (server?.state.one('anam-melekh')?.holotableItemsAdded as Record<string, number> | undefined)?.['Термальний детонатор'] === 2);

    // What the GM handed over shows up on the phone as a thing one can throw (F-104).
    await until(() => anam.got.some((m) => m.type === 'homebrew'
      && (m as { items: Record<string, { name: string }[]> }).items['anam-melekh']?.some((one) => one.name === 'Термальний детонатор') === true));
    anam.send({ type: 'throw-item', character: 'anam-melekh', item: 'Термальний детонатор', total: 14 });
    await until(() => gm.combat()?.lastThrow !== undefined);
    const thrown = gm.combat()?.lastThrow as ThrownItem;
    expect(thrown.character).toBe('anam-melekh');
    expect(thrown.total, 'число — те, що ввела людина').toBe(14);
    expect(thrown.damage).toBe('3d6 energy');
    expect(thrown.save).toEqual({ ability: 'Dexterity', dc: 15 });
    expect(thrown.area).toBe('радіус 6 м');

    // Nobody lost hit points by themselves: the GM still has to say who it caught.
    const enemies = gm.combat()?.order.filter((f) => f.kind === 'enemy') ?? [];
    expect(enemies.every((one) => one.enemy !== undefined && one.enemy.hp === one.enemy.maxHp), 'сам нікого не зачепив').toBe(true);

    // And the grenade is gone from the inventory, like any consumable.
    const used = server?.state.one('anam-melekh')?.holotableItemsUsed as Record<string, number> | undefined;
    expect(Object.values(used ?? {})).toEqual([1]);
    expect(gm.notes().some((note) => note.includes('кинуто') && note.includes('14'))).toBe(true);

    // The GM deals it out with the ordinary enemy damage, then clears the note.
    const first = enemies[0] as { id: string; enemy?: { hp: number; maxHp: number } };
    const fullHp = first.enemy?.maxHp ?? 0;
    gm.send({ type: 'enemy-damage', enemy: first.id, amount: 14 });
    // A trooper has fewer than fourteen hit points, so the grenade simply drops him.
    await until(() => (gm.combat()?.order.find((one) => one.id === first.id)?.enemy?.hp ?? fullHp) === Math.max(0, fullHp - 14));
    gm.send({ type: 'throw-done' });
    await until(() => gm.combat()?.lastThrow === undefined);
  });

  it('чужого предмета не кинеш, і того, чого немає, теж', async () => {
    const { port } = await table();
    const gm = await screen(port, { role: 'gm' });
    const anam = await screen(port, { role: 'player', character: 'anam-melekh' });
    gm.send({ type: 'combat-start' });
    await until(() => gm.combat() !== null);

    anam.send({ type: 'throw-item', character: 'sandra-vong', item: 'Термальний детонатор', total: 10 });
    await until(() => anam.refusals().length === 1);
    expect(anam.refusals()[0]).toContain('власник');

    anam.send({ type: 'throw-item', character: 'anam-melekh', item: 'Vibrostaff', total: 10 });
    await until(() => anam.refusals().length === 2);
    expect(anam.refusals()[1], 'вібростаф не кидають').toContain('кидка');

    anam.send({ type: 'throw-item', character: 'anam-melekh', item: 'Термальний детонатор', total: 10 });
    await until(() => anam.refusals().length === 3);
    expect(anam.refusals()[2], 'гранати в нього немає').toContain('закінчився');

    anam.send({ type: 'throw-done' });
    await until(() => anam.refusals().length === 4);
    expect(anam.refusals()[3]).toContain('майстер');
  });

  it('на телефоні видно, що кидаєш, і куди вписати суму', () => {
    const grenade: HomebrewItem = {
      name: 'Термальний детонатор', quantity: 2, note: '', consumable: true, effects: [],
      throw: GRENADE.throw,
    };
    const plain: HomebrewItem = {
      name: 'Стимулятор', quantity: 1, note: '', consumable: true,
      effects: [{ target: 'ability:Dexterity', bonus: 2, until: 'fight' }],
    };
    const html = renderToStaticMarkup(createElement(Throwables, {
      items: [grenade, plain], throwItem: () => undefined,
    }));
    expect(html).toContain('Кинути');
    expect(html).toContain('Термальний детонатор');
    expect(html).toContain('3d6 energy');
    expect(html).toContain('Спритність DC 15');
    expect(html).toContain('радіус 6 м');
    expect(html, 'стимулятор не кидають').not.toContain('Стимулятор');
    // Nothing left to throw, nothing to show.
    expect(renderToStaticMarkup(createElement(Throwables, {
      items: [grenade], used: { 'термальний детонатор': 2 }, throwItem: () => undefined,
    }))).toBe('');
  });

  it('у майстра кидок стоїть на столі з кнопками по кожному ворогу', () => {
    const thrown: ThrownItem = {
      character: 'anam-melekh', item: 'Термальний детонатор', round: 1, total: 15,
      damage: '3d6 energy', save: { ability: 'Dexterity', dc: 15 }, area: 'радіус 6 м',
    };
    const enemy = (id: string, name: string) => ({
      id, kind: 'enemy', character: '', name, modifier: 0, roll: null, total: null, said: null, counts: 'app',
    });
    const hits: { enemy: string; amount: number }[] = [];
    const html = renderToStaticMarkup(createElement(CombatBoard, {
      combat: {
        fighting: true, round: 1, turn: null, lastThrow: thrown,
        order: [enemy('e1', 'Navy Trooper 1'), enemy('e2', 'Navy Trooper 2')],
      } as never,
      start: () => undefined,
      roll: () => undefined,
      move: () => undefined,
      end: () => undefined,
      damageEnemy: (one: string, amount: number) => hits.push({ enemy: one, amount }),
      throwDone: () => undefined,
    } as never));
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text).toContain('кинув Термальний детонатор');
    expect(text).toContain('15');
    expect(text, 'половина — поруч, для тих, хто врятувався').toContain('половина 7');
    expect(text).toContain('Navy Trooper 1');
    expect(text).toContain('готово');
  });
});
