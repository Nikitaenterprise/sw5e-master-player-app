// Test for F-177. A tab of the player's own: who the character is.
//
// The owner's note: the players have no tab with their background and the other, less
// urgent things — alignment and the like. It should not go on the main screen, it should
// be a tab of its own.
//
// Reading the code found the tab was the smaller half of the problem. The text exists —
// the player wrote all of it on sw5e.com, in the character's `characteristics` — and it
// reached PAPER only (F-144). What the protocol carried to a screen was the alignment and
// the languages, and nothing else: no background, no traits, no ideal, no bond, no flaw,
// no appearance, no age. So there was nothing to put on a tab even if the tab existed.
//
// Now the server sends each screen the same profile paper prints — a player their own,
// the GM the party's — and the phone has a sixth tab for it. The canon's "five tabs"
// (section 6) is rewritten together with this, because the owner asked for the sixth by
// name.
import { describe, it, expect, afterEach } from 'vitest';
import WebSocket from 'ws';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { CharacterProfile, CharacterState, FromServer, SheetSummary } from '../packages/protocol/src/index.js';
import { computeSummaries, profilesForPrint } from '../apps/server/src/sheets.js';
import { start, type Server } from '../apps/server/src/index.js';
import { EMPTY, type Snapshot } from '../apps/web/src/connection.js';
import { AboutTab, PhoneScreen, PhoneTabs } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const summaries = computeSummaries(root, CHARACTERS);
const profiles = profilesForPrint(CHARACTERS);
const PARTY = ['alister', 'anam-melekh', 'krinzh-dor', 'nigra-4', 'sandra-vong'] as const;

const profileOf = (slug: string): CharacterProfile => {
  const found = profiles[slug];
  if (found === undefined) throw new Error(`немає біографії ${slug}`);
  return found;
};

/** What a person reads: tags off, and the entities React writes back as characters. */
const textOf = (html: string): string => html
  .replace(/<[^>]+>/g, ' ')
  .replace(/&#x27;/g, "'")
  .replace(/&quot;/g, '"')
  .replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ');

/** One player's phone, with the profiles the server sent them. */
function phone(slug: string, view: string): string {
  const characters: Record<string, CharacterState> = {};
  const sheets: Record<string, SheetSummary> = {};
  for (const who of PARTY) {
    characters[who] = {};
    const found = summaries[who];
    if (found !== undefined) sheets[who] = found;
  }
  const snapshot: Snapshot = { ...EMPTY, characters, sheets, profiles: { [slug]: profileOf(slug) } };
  return renderToStaticMarkup(createElement(PhoneScreen, {
    character: slug, snapshot, controls: { current: null }, initialView: view,
  } as Parameters<typeof PhoneScreen>[0]));
}

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

describe('F-177 · вкладка «Про персонажа»', () => {
  it('біографія доходить до клієнта — у всіх пʼятьох', () => {
    for (const slug of PARTY) {
      const profile = profileOf(slug);
      expect(profile.backstory.length, `${slug}: передісторія порожня`).toBeGreaterThan(50);
      expect(profile.traits.length, `${slug}: чотири риси книги`).toBe(4);
      expect(profile.looks.length, `${slug}: вигляд і папери`).toBeGreaterThan(4);
      const labels = profile.traits.map((t) => t.label);
      expect(labels, 'ідеал на місці').toContain('Ідеал');
      expect(labels, 'звʼязок на місці').toContain('Звʼязок');
      expect(labels, 'вада на місці').toContain('Вада');
    }
  });

  it('вкладка показує передісторію, характер і вигляд словами гравця', () => {
    for (const slug of PARTY) {
      const html = textOf(phone(slug, 'about'));
      const profile = profileOf(slug);
      expect(html, `${slug}: заголовок передісторії`).toContain('Передісторія');
      // The player's own first sentence, not a retelling of it.
      const opening = profile.backstory.replace(/\s+/g, ' ').slice(0, 40);
      expect(html, `${slug}: передісторія не та`).toContain(opening);
      expect(html, `${slug}: характер`).toContain('Характер');
      const ideal = profile.traits.find((t) => t.label === 'Ідеал')?.value ?? '';
      expect(html, `${slug}: ідеал на екрані`).toContain(ideal.replace(/\s+/g, ' ').slice(0, 30));
      expect(html, `${slug}: вигляд`).toContain('Вигляд');
    }
  });

  it('на телефоні шоста вкладка, і всі шість на своїх місцях', () => {
    const tabs = textOf(renderToStaticMarkup(createElement(PhoneTabs, {
      view: 'about', choose: () => undefined, unread: 0,
    })));
    for (const label of ['Лист', 'Сцена', 'Речі', 'Корабель', 'Роздатки', 'Про себе']) {
      expect(tabs, `немає вкладки «${label}»`).toContain(label);
    }
    // The tab the player is on is marked, so six tabs still say where you are.
    const html = renderToStaticMarkup(createElement(PhoneTabs, { view: 'about', choose: () => undefined, unread: 0 }));
    expect(html, 'поточна вкладка позначена').toContain('aria-current="page"');
  });

  it('«Лист» від цього не змінився — біографія на головний екран не поїхала', () => {
    const sheet = textOf(phone('krinzh-dor', 'sheet'));
    const profile = profileOf('krinzh-dor');
    expect(sheet, 'на листі немає передісторії').not.toContain('Передісторія');
    expect(sheet, 'і тексту її теж').not.toContain(profile.backstory.replace(/\s+/g, ' ').slice(0, 40));
    expect(sheet, 'а «Мій стан» на місці').toContain('Мій стан');
    expect(sheet, 'і навички теж').toContain('Навички');
  });

  it('порожня біографія не малює порожніх панелей', () => {
    const blank: CharacterProfile = {
      looks: [], appearance: '', traits: [], backstory: '', credits: 0,
      proficiencies: [], languages: [], notes: '',
    };
    const html = textOf(renderToStaticMarkup(createElement(AboutTab, { profile: blank })));
    expect(html, 'сказано просто, що нічого немає').toContain('нічого не розповідає');
    expect(html, 'без заголовків порожніх панелей').not.toContain('Характер');
    const missing = textOf(renderToStaticMarkup(createElement(AboutTab, {})));
    expect(missing, 'без біографії — те саме').toContain('нічого не розповідає');
  });

  it('живий стіл: гравцеві шлють його біографію, майстрові — усієї партії', async () => {
    const events = mkdtempSync(join(tmpdir(), 'holotable-f177-'));
    server = await start(0, { eventsDir: events, charactersDir: CHARACTERS, repoDir: events, stateDir: join(root, 'state') });
    const open = async (hello: Record<string, unknown>): Promise<FromServer[]> => {
      const socket = new WebSocket(`ws://127.0.0.1:${server?.port ?? 0}`);
      const heard: FromServer[] = [];
      socket.on('message', (raw) => heard.push(JSON.parse(raw.toString('utf8')) as FromServer));
      await new Promise<void>((done, fail) => { socket.on('open', () => done()); socket.on('error', fail); });
      socket.send(JSON.stringify({ type: 'hello', ...hello }));
      await new Promise((r) => setTimeout(r, 400));
      socket.close();
      return heard;
    };
    const mine = await open({ role: 'player', character: 'sandra-vong' });
    const sent = (mine.find((m) => m.type === 'profiles') as { profiles?: Record<string, CharacterProfile> } | undefined)?.profiles ?? {};
    expect(Object.keys(sent), 'гравцеві — лише його власна').toEqual(['sandra-vong']);
    expect(sent['sandra-vong']?.backstory.length ?? 0, 'і вона не порожня').toBeGreaterThan(50);

    const gm = await open({ role: 'gm' });
    const all = (gm.find((m) => m.type === 'profiles') as { profiles?: Record<string, CharacterProfile> } | undefined)?.profiles ?? {};
    expect(Object.keys(all).sort(), 'майстрові — вся партія').toEqual([...PARTY].sort());
  });
});
