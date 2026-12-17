// Messages at the table (F-187).
//
// Why a chat for people sitting in the same room: secrets. Telling the GM you are quietly
// going through somebody's pockets, agreeing something between two players without the
// rest hearing, getting from the GM what only your character sees. The only such channel
// before was handouts (F-071), and they go one way.
//
// A conversation IS its set of members, and nothing else is stored (ADR 0003): Sandra with
// Alister is one, Sandra with Krinzh-Dor and Anam is another, and they do not meet. The
// server gives each screen only the conversations it is in, so what is not shown here was
// never sent here.
import { useState, type JSX } from 'react';
import { CHAT_GM, CHAT_TEXT_MAX, chatKey, chatThreads, type ChatMessage, type ChatThread } from '@holotable/protocol';
import { name } from './characters.js';

/** Who a member is, in the words of the table: a character's name, or the GM. */
export const memberName = (member: string): string => (member === CHAT_GM ? 'Майстер' : name(member));

/** Everyone in a conversation except the one looking at it. */
export const otherMembers = (members: string[], self: string): string[] => members.filter((m) => m !== self);

/** A conversation's title: who is in it, besides you. */
export const threadTitle = (members: string[], self: string): string =>
  otherMembers(members, self).map(memberName).join(', ');

/**
 * The first words of the last message, for the line in the list. Cut here rather than in
 * CSS: `overflow: hidden` in this stylesheet would also reach the printed sheet, where a
 * page that does not fit must move to the next one instead of being cut off (F-030).
 */
const PREVIEW_MAX = 60;
const preview = (text: string): string =>
  (text.length <= PREVIEW_MAX ? text : `${text.slice(0, PREVIEW_MAX - 1).trimEnd()}…`);

const clock = (at: number): string =>
  new Date(at).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });

/**
 * The chat on one screen: the conversations on the left, the open one on the right, and a
 * line to write in. The same component serves the phone and the GM — what differs is only
 * who `self` is and who may be picked for a new conversation.
 */
export function Chat({ self, party, messages, unread = [], send, onRead }: {
  /** This screen in the member list: a character's slug, or `gm`. */
  self: string;
  /** Who a new conversation may be started with, by slug (the GM included, as `gm`). */
  party: string[];
  messages: ChatMessage[];
  /** Ids this screen has not read yet, for the mark beside a conversation. */
  unread?: string[];
  send: (members: string[], text: string) => void;
  /** Called with the ids of the open conversation, so the screen can mark them read. */
  onRead?: (ids: string[]) => void;
}): JSX.Element {
  const threads = chatThreads(messages);
  const [openKey, setOpen] = useState<string | null>(null);
  const [picking, setPicking] = useState<string[]>([]);
  const [text, setText] = useState('');
  const open: ChatThread | undefined = threads.find((t) => t.key === openKey) ?? threads[0];
  const openMembers = open?.members ?? [];
  const show = (thread: ChatThread): void => {
    setOpen(thread.key);
    onRead?.(thread.messages.map((m) => m.id));
  };
  const write = (members: string[]): void => {
    const said = text.trim();
    if (said === '' || members.length < 2) return;
    send(members, said);
    setText('');
    setOpen(chatKey(members));
    setPicking([]);
  };
  return (
    <div className="chat">
      <div className="chat-threads">
        {threads.length === 0 && <p className="hint">Розмов ще немає.</p>}
        {threads.map((thread) => {
          const fresh = thread.messages.filter((m) => unread.includes(m.id)).length;
          const last = thread.messages.at(-1);
          return (
            <button
              key={thread.key}
              type="button"
              className={thread.key === open?.key ? 'chat-thread on' : 'chat-thread'}
              onClick={() => show(thread)}
            >
              <b>{threadTitle(thread.members, self)}</b>
              {fresh > 0 && <span className="badge">{fresh}</span>}
              {last !== undefined && <small>{preview(last.text)}</small>}
            </button>
          );
        })}
        <ChatNew party={party.filter((p) => p !== self)} picked={picking} pick={setPicking} />
      </div>

      <div className="chat-open">
        {picking.length > 0 ? (
          <p className="ds-label">Нова розмова: {picking.map(memberName).join(', ')}</p>
        ) : (
          open !== undefined && <p className="ds-label">{threadTitle(open.members, self)}</p>
        )}
        <ul className="chat-messages">
          {picking.length === 0 && open?.messages.map((message) => {
            const who = message.author.character ?? (message.author.kind === 'gm' ? CHAT_GM : '');
            return (
              <li key={message.id} className={who === self ? 'chat-message mine' : 'chat-message'}>
                <span className="who">{memberName(who)}</span>
                <span className="said">{message.text}</span>
                <small className="at">{clock(message.at)}</small>
              </li>
            );
          })}
        </ul>
        <form
          className="chat-write"
          onSubmit={(ev) => {
            ev.preventDefault();
            write(picking.length > 0 ? [...picking, self] : openMembers);
          }}
        >
          <input
            value={text}
            maxLength={CHAT_TEXT_MAX}
            onChange={(ev) => setText(ev.target.value)}
            placeholder={picking.length > 0 ? 'перше повідомлення' : 'написати'}
            aria-label="Повідомлення"
          />
          <button type="submit" className="ds-btn" disabled={text.trim() === '' || (picking.length === 0 && openMembers.length < 2)}>
            надіслати
          </button>
        </form>
      </div>
    </div>
  );
}

/** Starting a conversation: tick who is in it. An empty one cannot be made at all. */
function ChatNew({ party, picked, pick }: {
  party: string[];
  picked: string[];
  pick: (members: string[]) => void;
}): JSX.Element {
  return (
    <details className="chat-new" open={picked.length > 0}>
      <summary>+ нова розмова</summary>
      {party.map((member) => (
        <label key={member}>
          <input
            type="checkbox"
            checked={picked.includes(member)}
            onChange={(ev) => pick(ev.target.checked ? [...picked, member] : picked.filter((m) => m !== member))}
          />
          {memberName(member)}
        </label>
      ))}
    </details>
  );
}
