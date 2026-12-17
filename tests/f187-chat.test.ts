// Test for F-187. Messages at the table.
//
// The owner's order of 17.12.2026: players can write to the GM, the GM to one or several
// players, players to each other; one player can have several conversations that do not
// meet — Sandra with Alister in one, Sandra with Krinzh-Dor and Anam in another. Files and
// pictures he called minor himself, so text is all there is here.
//
// Why a chat for people sitting around one table: secrets. Saying to the GM that you are
// quietly going through somebody's pockets, agreeing something between two players without
// the others hearing it, getting from the GM what only your character sees. The one
// channel of that kind before was handouts (F-071), and they only go one way.
//
// So the thing this test guards hardest is not the typing — it is that a message is in
// nobody else's JSON at all. The same rule the enemies' numbers follow (F-055): a screen
// that is not in the conversation is not told that anything happened.
import { describe, it, expect, afterEach } from 'vitest';
import WebSocket from 'ws';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import {
  parseChatSend, chatFor, chatKey, chatSelf, chatThreads, isChatLine,
  CHAT_GM, CHAT_TEXT_MAX, CHAT_MEMBERS_MAX,
  type ChatMessage, type FromServer,
} from '../packages/protocol/src/index.js';
import { start, type Server } from '../apps/server/src/index.js';
import { Log } from '../apps/server/src/log.js';
import { Chat, threadTitle } from '../apps/web/src/Chat.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');

/** A message as the log keeps it. */
const said = (members: string[], text: string, author: string, at = 1): ChatMessage => ({
  type: 'chat.message', id: `m${String(at)}`, at,
  author: author === CHAT_GM ? { kind: 'gm', id: 'gm-1' } : { kind: 'player', id: `p-${author}`, character: author },
  members: [...members].sort(), text,
});

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

/** One socket, greeted and listening. */
async function open(port: number, hello: Record<string, unknown>): Promise<{ socket: WebSocket; heard: FromServer[] }> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}`);
  const heard: FromServer[] = [];
  socket.on('message', (raw) => heard.push(JSON.parse(raw.toString('utf8')) as FromServer));
  await new Promise<void>((done, fail) => { socket.on('open', () => done()); socket.on('error', fail); });
  socket.send(JSON.stringify({ type: 'hello', ...hello }));
  await new Promise((r) => setTimeout(r, 250));
  return { socket, heard };
}

/** Every message this screen was ever sent, by id. */
const seenBy = (heard: FromServer[]): ChatMessage[] => {
  const last = [...heard].reverse().find((m) => m.type === 'chat') as { messages?: ChatMessage[] } | undefined;
  return last?.messages ?? [];
};

describe('F-187 · чат за столом', () => {
  it('розмова — це її учасники, і дві розмови одного гравця не пересікаються', () => {
    const withAlister = said(['sandra-vong', 'alister'], 'прикрий мене', 'sandra-vong', 1);
    const withTwo = said(['sandra-vong', 'krinzh-dor', 'anam-melekh'], 'він бреше', 'sandra-vong', 2);
    const threads = chatThreads([withAlister, withTwo]);
    expect(threads.length, 'дві окремі розмови').toBe(2);
    // The one spoken in last comes first.
    expect(threads[0]?.messages[0]?.text).toBe('він бреше');
    expect(chatKey(['alister', 'sandra-vong']), 'порядок учасників нічого не міняє')
      .toBe(chatKey(['sandra-vong', 'alister']));
    expect(chatKey(['sandra-vong', 'alister']) === chatKey(['sandra-vong', 'krinzh-dor', 'anam-melekh'])).toBe(false);
    // Alister is in the first and knows nothing of the second.
    expect(chatFor([withAlister, withTwo], 'player', 'alister').map((m) => m.text)).toEqual(['прикрий мене']);
    expect(chatFor([withAlister, withTwo], 'player', 'krinzh-dor').map((m) => m.text)).toEqual(['він бреше']);
  });

  it('майстер бачить лише ті розмови, де він сам', () => {
    const toGm = said(['sandra-vong', CHAT_GM], 'нишком перевіряю кишені', 'sandra-vong', 1);
    const between = said(['sandra-vong', 'alister'], 'не кажи майстрові', 'sandra-vong', 2);
    expect(chatFor([toGm, between], 'gm').map((m) => m.text)).toEqual(['нишком перевіряю кишені']);
    expect(chatSelf('gm'), 'майстер у списку учасників — це gm').toBe(CHAT_GM);
    expect(chatSelf('player', 'alister')).toBe('alister');
    expect(chatSelf('player'), 'без персонажа розмов немає').toBeNull();
  });

  it('повідомлення перевіряється до того, як щось станеться', () => {
    expect(parseChatSend({ type: 'chat-send', members: ['alister', 'sandra-vong'], text: ' привіт ' }))
      .toEqual({ type: 'chat-send', members: ['alister', 'sandra-vong'], text: 'привіт' });
    // The smallest conversation is two: a message to yourself is a note, not a chat.
    expect(String(parseChatSend({ type: 'chat-send', members: ['alister'], text: 'сам собі' }))).toContain('щонайменше двоє');
    expect(String(parseChatSend({ type: 'chat-send', members: ['alister', 'alister'], text: 'двічі' }))).toContain('щонайменше двоє');
    expect(String(parseChatSend({ type: 'chat-send', members: ['alister', 'sandra-vong'], text: '   ' }))).toContain('від 1 до');
    expect(String(parseChatSend({ type: 'chat-send', members: ['alister', 'sandra-vong'], text: 'x'.repeat(CHAT_TEXT_MAX + 1) }))).toContain('від 1 до');
    const crowd = Array.from({ length: CHAT_MEMBERS_MAX + 1 }, (_, i) => `p${String(i)}`);
    expect(String(parseChatSend({ type: 'chat-send', members: crowd, text: 'усім' }))).toContain('щонайбільше');
    expect(isChatLine(said(['a', 'b'], 'x', 'a')), 'журнал упізнає свій рядок').toBe(true);
  });

  it('живий стіл: повідомлення доходить до учасників — і більше нікому', async () => {
    const events = mkdtempSync(join(tmpdir(), 'holotable-f187-'));
    server = await start(0, { eventsDir: events, charactersDir: CHARACTERS, repoDir: events, stateDir: join(root, 'state') });
    const port = server.port;
    const sandra = await open(port, { role: 'player', character: 'sandra-vong' });
    const alister = await open(port, { role: 'player', character: 'alister' });
    const krinzh = await open(port, { role: 'player', character: 'krinzh-dor' });
    const gm = await open(port, { role: 'gm' });

    sandra.socket.send(JSON.stringify({ type: 'chat-send', members: ['sandra-vong', 'alister'], text: 'прикрий мене, я зайду ззаду' }));
    await new Promise((r) => setTimeout(r, 400));

    expect(seenBy(sandra.heard).map((m) => m.text), 'у того, хто написав').toEqual(['прикрий мене, я зайду ззаду']);
    expect(seenBy(alister.heard).map((m) => m.text), 'у того, кому написали').toEqual(['прикрий мене, я зайду ззаду']);
    // The whole point: not "shown to nobody else" but not sent to anybody else at all.
    expect(JSON.stringify(krinzh.heard), 'у стороннього немає жодного байта цього тексту')
      .not.toContain('прикрий мене');
    expect(JSON.stringify(gm.heard), 'і в майстра теж — він не в цій розмові')
      .not.toContain('прикрий мене');

    // A player writing to the GM: both, and nobody else.
    sandra.socket.send(JSON.stringify({ type: 'chat-send', members: ['sandra-vong', CHAT_GM], text: 'нишком перевіряю кишені' }));
    await new Promise((r) => setTimeout(r, 400));
    expect(seenBy(gm.heard).map((m) => m.text)).toEqual(['нишком перевіряю кишені']);
    expect(JSON.stringify(alister.heard), 'Алістер цього не чув').not.toContain('кишені');

    // The GM to two at once: the same message to both, and the third hears nothing.
    gm.socket.send(JSON.stringify({ type: 'chat-send', members: [CHAT_GM, 'alister', 'krinzh-dor'], text: 'ви обоє бачите тінь' }));
    await new Promise((r) => setTimeout(r, 400));
    expect(seenBy(alister.heard).some((m) => m.text === 'ви обоє бачите тінь')).toBe(true);
    expect(seenBy(krinzh.heard).some((m) => m.text === 'ви обоє бачите тінь')).toBe(true);
    expect(seenBy(sandra.heard).some((m) => m.text.includes('тінь')), 'Сандра не в тій розмові').toBe(false);
    expect(JSON.stringify(sandra.heard), 'і тексту цього повідомлення в її потоці немає')
      .not.toContain('ви обоє бачите тінь');

    for (const c of [sandra, alister, krinzh, gm]) c.socket.close();
    // And it is all in the log, as lines of its own (ADR 0002).
    const lines = new Log(events).readAll();
    expect(lines.chat.length, 'три рядки журналу').toBe(3);
    expect(lines.chat.every((l) => l.type === 'chat.message' && l.members.length >= 2)).toBe(true);
    expect(lines.corruptLines).toBe(0);
  });

  it('живий стіл: у чужу розмову не напишеш і за когось не напишеш', async () => {
    const events = mkdtempSync(join(tmpdir(), 'holotable-f187-rights-'));
    server = await start(0, { eventsDir: events, charactersDir: CHARACTERS, repoDir: events, stateDir: join(root, 'state') });
    const sandra = await open(server.port, { role: 'player', character: 'sandra-vong' });
    // A conversation she is not in.
    sandra.socket.send(JSON.stringify({ type: 'chat-send', members: ['alister', 'krinzh-dor'], text: 'підслухаю' }));
    // And a member who is not at this table at all.
    sandra.socket.send(JSON.stringify({ type: 'chat-send', members: ['sandra-vong', 'darth-vader'], text: 'ау' }));
    await new Promise((r) => setTimeout(r, 400));
    const refusals = sandra.heard.filter((m) => m.type === 'refused') as { reason: string }[];
    expect(refusals.length, 'обидві спроби відхилено').toBe(2);
    expect(refusals[0]?.reason).toContain('де ти сам');
    expect(refusals[1]?.reason).toContain('немає таких гравців');
    sandra.socket.close();
    expect(new Log(events).readAll().chat, 'у журнал нічого не лягло').toEqual([]);
  });

  it('F-009: двоє пишуть одночасно — жодне повідомлення не загублено й після перезапуску', async () => {
    const events = mkdtempSync(join(tmpdir(), 'holotable-f187-race-'));
    server = await start(0, { eventsDir: events, charactersDir: CHARACTERS, repoDir: events, stateDir: join(root, 'state') });
    const sandra = await open(server.port, { role: 'player', character: 'sandra-vong' });
    const alister = await open(server.port, { role: 'player', character: 'alister' });
    const pair = ['sandra-vong', 'alister'];
    // Both press at the same moment, three messages each, no waiting between them.
    for (let i = 0; i < 3; i += 1) {
      sandra.socket.send(JSON.stringify({ type: 'chat-send', members: pair, text: `с${String(i)}` }));
      alister.socket.send(JSON.stringify({ type: 'chat-send', members: pair, text: `а${String(i)}` }));
    }
    await new Promise((r) => setTimeout(r, 700));
    const texts = seenBy(sandra.heard).map((m) => m.text).sort();
    expect(texts, 'усі шість на місці, у кожного').toEqual(['а0', 'а1', 'а2', 'с0', 'с1', 'с2']);
    expect(seenBy(alister.heard).map((m) => m.text).sort()).toEqual(texts);
    const ids = new Set(seenBy(sandra.heard).map((m) => m.id));
    expect(ids.size, 'і жодне не задвоїлось').toBe(6);
    sandra.socket.close();
    alister.socket.close();
    await server.close();

    // A restart loses nothing: the log is the source of truth (ADR 0002).
    server = await start(0, { eventsDir: events, charactersDir: CHARACTERS, repoDir: events, stateDir: join(root, 'state') });
    const again = await open(server.port, { role: 'player', character: 'alister' });
    expect(seenBy(again.heard).map((m) => m.text).sort(), 'після перезапуску — ті самі шість').toEqual(texts);
    again.socket.close();
  });

  it('екран каже, з ким розмова, і хто що сказав', () => {
    const messages = [
      said(['sandra-vong', 'alister'], 'прикрий мене', 'sandra-vong', 1),
      said(['sandra-vong', 'alister'], 'прикриваю', 'alister', 2),
      said(['sandra-vong', CHAT_GM], 'нишком перевіряю кишені', 'sandra-vong', 3),
    ];
    const html = renderToStaticMarkup(createElement(Chat, {
      self: 'sandra-vong', party: [CHAT_GM, 'alister', 'krinzh-dor'], messages, send: () => undefined,
    }));
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text, 'розмова з майстром').toContain('Майстер');
    expect(text, 'і розмова з Алістером').toContain('Алістер');
    expect(text, 'можна почати нову').toContain('нова розмова');
    // Opened by default is the one spoken in last — the message to the GM.
    expect(text, 'видно останню розмову').toContain('нишком перевіряю кишені');
    expect(threadTitle(['sandra-vong', 'alister'], 'sandra-vong'), 'назва розмови — хто в ній, крім тебе').toBe('Алістер');
    expect(threadTitle(['sandra-vong', CHAT_GM, 'alister'], 'sandra-vong')).toContain('Майстер');
  });
});
