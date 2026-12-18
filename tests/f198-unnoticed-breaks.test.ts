// Test for F-198. Two breakages that no test noticed.
//
// On 19.12.2026 the code was broken on purpose, one line at a time, to see whether the
// tests fall. Two breakages went through a green check:
// 1. The phone stopped dropping a change from its queue when the server confirmed it.
//    Usually the event itself clears the queue, so nothing was seen. But when there is no
//    event — the change was refused, or it was applied and the answer got lost with the
//    wifi — only the confirmation does it. Without it the phone says "not sent" for the
//    rest of the evening and shows the number changed twice.
// 2. The engine stopped saying that the worn armour gives disadvantage on Stealth.
//
// The client is the real one (apps/web/src/connection.ts) against a real server.
import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { computeSheet } from '../packages/engine/src/index.js';
import type { RawCharacter } from '../packages/schema/src/rawCharacter.js';
import { start, type Options, type Server } from '../apps/server/src/index.js';
import { connect, type Controls, type Snapshot } from '../apps/web/src/connection.js';

const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const Native = globalThis.WebSocket;

let server: Server | null = null;
let client: Controls | null = null;
afterEach(async () => {
  client?.disconnect();
  client = null;
  globalThis.WebSocket = Native;
  await server?.close();
  server = null;
});

const until = async (what: string, check: () => boolean): Promise<void> => {
  const end = Date.now() + 10_000;
  while (!check() && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
  expect(check(), what).toBe(true);
};

function options(): Options {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f198-'));
  return { eventsDir: dir, charactersDir: CHARACTERS, repoDir: dir, stateDir: dir, sessionNumber: 1 };
}

const linesOf = (o: Options): number => {
  const file = join(o.eventsDir as string, 'session-01.jsonl');
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter((l) => l.trim() !== '').length : 0;
};

/** The phone of one player, as the browser runs it. */
async function phone(port: number, character: string): Promise<{ controls: Controls; now: () => Snapshot }> {
  const g = globalThis as Record<string, unknown>;
  g['location'] = { protocol: 'http:', host: `127.0.0.1:${String(port)}` };
  g['window'] = globalThis;
  let snapshot: Snapshot | null = null;
  const controls = connect('player', character, (s) => { snapshot = s; });
  client = controls;
  const now = (): Snapshot => snapshot as unknown as Snapshot;
  await until('телефон підключився', () => now()?.connection.status === 'online' && now().characters[character] !== undefined);
  return { controls, now };
}

describe('F-198 підтверджена зміна не лишається в черзі телефона', () => {
  it('відмовлену зміну телефон прибирає з черги, а не шле весь вечір', async () => {
    const o = options();
    server = await start(0, o);
    const { controls, now } = await phone(server.port, 'alister');
    controls.sendChange('nigra-4', { exhaustion: 1 });
    expect(now().pending).toBe(1);
    await until('сервер відмовив', () => now().refusal !== null);
    await until('черга порожня', () => now().pending === 0);
    expect(now().queued).toEqual([]);
    expect(linesOf(o), 'чужого листа не змінено').toBe(0);
  });

  it('відповідь загубилась разом із wifi: після повернення зміна одна, і черга порожня', async () => {
    // A socket that goes deaf: the server hears the phone, the phone hears nothing.
    let deaf = false;
    globalThis.WebSocket = class extends Native {
      override addEventListener(type: string, listener: unknown, how?: unknown): void {
        const heard = type !== 'message' ? listener : (event: unknown): void => {
          if (!deaf) (listener as (e: unknown) => void)(event);
        };
        super.addEventListener(type as 'message', heard as () => void, how as boolean | undefined);
      }
    } as typeof WebSocket;

    const o = options();
    server = await start(0, o);
    const { controls, now } = await phone(server.port, 'sandra-vong');
    const before = Number(now().characters['sandra-vong']?.temporaryHitPoints ?? 0);
    deaf = true;
    controls.sendChange('sandra-vong', { temporaryHitPoints: before + 5 });
    await until('сервер записав зміну', () => linesOf(o) === 1);
    expect(now().pending, 'телефон про це ще не знає').toBe(1);

    controls.setCut(true);
    await until('звʼязок обірвано', () => now().connection.status === 'cut');
    deaf = false;
    controls.setCut(false);
    await until('черга порожня', () => now().connection.status === 'online' && now().pending === 0);
    expect(linesOf(o), 'повторна відправка не задвоїла зміну').toBe(1);
    expect(now().characters['sandra-vong']?.temporaryHitPoints).toBe(before + 5);
  });
});

describe('F-198 броня, що заважає Скритності, каже про це', () => {
  const compendium = loadCompendium({ root: join(import.meta.dirname, '..') });
  const nigra = readFileSync(join(CHARACTERS, 'nigra-4.json'), 'utf8');
  const wearing = (...pieces: { name: string; equipped?: boolean }[]): boolean => {
    const raw = JSON.parse(nigra) as RawCharacter;
    raw.equipment = pieces.map(({ name, equipped }) => ({ name, quantity: 1, category: 'Equipment', equipped: equipped ?? true }));
    raw.customEquipment = [];
    return computeSheet(raw, compendium).armorClass.stealthDisadvantage;
  };

  it('кожна броня з книги каже рівно те, що написано в книзі', () => {
    const armor = compendium.all('equipment')
      .filter((d) => d['category'] === 'armor' && !/^\+/.test(String(d['armorClass'])));
    const loud = armor.filter((d) => d['stealthDisadvantage'] === true);
    expect(loud.length, 'у книзі є броня, що заважає').toBeGreaterThan(0);
    expect(loud.length, 'і є така, що ні').toBeLessThan(armor.length);
    for (const piece of armor) expect(wearing({ name: piece.name }), piece.name).toBe(piece['stealthDisadvantage'] === true);
  });

  it('заважає лише вдягнена', () => {
    expect(wearing({ name: 'Battle armor' })).toBe(true);
    expect(wearing({ name: 'Battle armor', equipped: false })).toBe(false);
    expect(wearing({ name: 'Combat suit' }, { name: 'Battle armor', equipped: false })).toBe(false);
    expect(wearing()).toBe(false);
  });
});
