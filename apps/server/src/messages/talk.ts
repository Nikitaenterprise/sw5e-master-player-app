// What people pass to each other (F-071, F-187): letters, pictures, messages.
//
// Part of the table of handlers (F-196): see game.ts for what each of them is given.
import {
  parseChatSend,
  chatSelf,
  CHAT_GM,
  parseHandoutSend,
  type Handout,
  type ChatMessage,
  type HandoutWithdrawn,
  parseHandoutWithdraw,
} from '@holotable/protocol';
import { randomUUID } from 'node:crypto';
import type { Game, Handlers } from './game.js';

export function talkHandlers(game: Game) {
  const { send, log, state, chat, connected, sendChat, handouts, sendHandouts } = game;

  return {
    // A message at the table (F-187). Who may write it: anyone who is IN the
    // conversation — the GM to players, a player to the GM, players to each other. A
    // player cannot write themselves into somebody else's conversation, and cannot
    // write as somebody else: the author is taken from the connection, never from the
    // message.
    'chat-send': ({ data, socket, who, authorOf }) => {
      const sent = parseChatSend(data);
      if (typeof sent === 'string') {
        send(socket, { type: 'refused', reason: sent });
        return;
      }
      const self = chatSelf(who.role === 'gm' ? 'gm' : 'player', who.character);
      if (self === null) {
        send(socket, { type: 'refused', reason: 'ти підключився без персонажа' });
        return;
      }
      if (!sent.members.includes(self)) {
        send(socket, { type: 'refused', reason: 'писати можна лише в розмову, де ти сам' });
        return;
      }
      const party = state.party();
      const strangers = sent.members.filter((m) => m !== CHAT_GM && !party.includes(m));
      if (strangers.length > 0) {
        send(socket, { type: 'refused', reason: `немає таких гравців: ${strangers.join(', ')}` });
        return;
      }
      const message: ChatMessage = {
        type: 'chat.message', id: randomUUID(), at: Date.now(), author: authorOf(),
        members: sent.members, text: sent.text,
      };
      log.append(message);
      chat.push(message);
      // Only the members hear it; everyone else is not told that anything happened.
      for (const c of connected.values()) {
        const them = chatSelf(c.role === 'gm' ? 'gm' : 'player', c.character);
        if (them !== null && sent.members.includes(them)) sendChat(c);
      }
    },

    'handout-send': ({ data, socket, who, authorOf }) => {
      if (who.role !== 'gm') {
        send(socket, { type: 'refused', reason: 'роздатки надсилає майстер' });
        return;
      }
      const sent = parseHandoutSend(data);
      if (typeof sent === 'string') {
        send(socket, { type: 'refused', reason: sent });
        return;
      }
      const party = state.party();
      const strangers = sent.to.filter((slug) => !party.includes(slug));
      if (strangers.length > 0) {
        send(socket, { type: 'refused', reason: `немає таких гравців: ${strangers.join(', ')}` });
        return;
      }
      const handout: Handout = {
        id: randomUUID(), at: Date.now(), author: authorOf(), type: 'handout.sent',
        title: sent.title, text: sent.text, to: sent.to,
        ...(sent.mono === true ? { mono: true } : {}),
        ...(sent.picture === undefined ? {} : { picture: sent.picture }),
      };
      log.append(handout);
      // The line on disk carries no session number; the copy the screens get does, and
      // it is the one the log would give back on the next read (F-170).
      handouts.push({ ...handout, session: log.sessionNumber });
      for (const c of connected.values()) sendHandouts(c);
    },

    // Taking a handout back (F-105): a line of its own; the one sent stays in the log.
    'handout-withdraw': ({ data, socket, who, authorOf }) => {
      if (who.role !== 'gm') {
        send(socket, { type: 'refused', reason: 'роздатки відкликає майстер' });
        return;
      }
      const back = parseHandoutWithdraw(data);
      if (typeof back === 'string') {
        send(socket, { type: 'refused', reason: back });
        return;
      }
      if (!handouts.some((h) => h.type === 'handout.sent' && h.id === back.handout)) {
        send(socket, { type: 'refused', reason: 'такої роздатки немає' });
        return;
      }
      const line: HandoutWithdrawn = {
        id: randomUUID(), at: Date.now(), author: authorOf(), type: 'handout.withdrawn', handout: back.handout, from: back.from,
      };
      log.append(line);
      handouts.push(line);
      for (const c of connected.values()) sendHandouts(c);
    },
  } satisfies Partial<Handlers>;
}
