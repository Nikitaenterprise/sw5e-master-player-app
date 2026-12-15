// Handouts (F-071): a letter, a note, a clue the GM hands out — on the phones, not on
// paper. The GM writes it and picks who gets it; each phone shows only what is its own.
//
// F-170: the list is cut into evenings. Handouts were never lost — every one of them is
// a line in a session log and the server reads them all — but the screen was one flat
// list with no idea of a session in it, growing without end and without a mark where one
// game stopped and the next began.
import { useState, type JSX } from 'react';
import { HANDOUT_TEXT_MAX, HANDOUT_TITLE_MAX, type Handout } from '@holotable/protocol';
import { name } from './characters.js';
import { whenText } from './feed.js';

/** Who a handout went to, in words. */
export const recipientsText = (to: string[]): string => (to.length === 0 ? 'усім' : to.map(name).join(', '));

/** One evening's handouts, newest first inside it. */
export interface HandoutGroup {
  /** The log file the handouts came from; 0 when a line predates the stamp. */
  session: number;
  /** When that evening's first handout went out — the date shown on the group. */
  at: number;
  items: Handout[];
}

/** The handouts split by the evening they went out on, the newest evening first. */
export function groupBySession(handouts: Handout[]): HandoutGroup[] {
  const by = new Map<number, Handout[]>();
  for (const h of handouts) {
    const n = h.session ?? 0;
    const held = by.get(n);
    if (held === undefined) by.set(n, [h]);
    else held.push(h);
  }
  return [...by.entries()]
    .map(([session, items]) => ({
      session,
      at: Math.min(...items.map((h) => h.at)),
      items: [...items].reverse(),
    }))
    .sort((a, b) => b.session - a.session);
}

/** The line over a group: which evening it was, and the day that evening started. */
export const sessionLabel = (group: HandoutGroup): string => {
  const day = new Date(group.at).toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit' });
  return `${group.session === 0 ? 'Давні роздатки' : `Сесія ${String(group.session)}`} · ${day}`;
};

/** The GM's desk: write a handout, pick who gets it, see what went out. */
export function HandoutDesk({
  party,
  handouts,
  send,
  withdraw,
  now = Date.now(),
}: {
  party: string[];
  handouts: Handout[];
  send: (title: string, text: string, to: string[]) => void;
  /** Take one back — from these players, or from everyone (F-105). */
  withdraw?: (handout: string, from: string[]) => void;
  now?: number;
}): JSX.Element {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [to, setTo] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <section className="handout-desk">
      <h2>Роздатки</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim() === '' || text.trim() === '') {
            setProblem('потрібні і назва, і текст');
            return;
          }
          send(title.trim(), text.trim(), to);
          setTitle('');
          setText('');
          setTo([]);
          setProblem(null);
        }}
      >
        <input value={title} maxLength={HANDOUT_TITLE_MAX} onChange={(e) => setTitle(e.target.value)} placeholder="назва: Лист від Гора Грота" aria-label="Назва роздатки" />
        <textarea value={text} maxLength={HANDOUT_TEXT_MAX} onChange={(e) => setText(e.target.value)} rows={4} placeholder="текст, як його прочитає гравець" aria-label="Текст роздатки" />
        <div className="handout-to">
          <span>Кому:</span>
          {party.map((slug) => (
            <label key={slug}>
              <input type="checkbox" checked={to.includes(slug)} onChange={(e) => setTo(e.target.checked ? [...to, slug] : to.filter((x) => x !== slug))} />
              {name(slug)}
            </label>
          ))}
          <small>{to.length === 0 ? 'нікого не позначено — отримають усі' : `лише: ${recipientsText(to)}`}</small>
        </div>
        <div className="handout-buttons">
          <button type="submit">надіслати</button>
          {problem !== null && <span className="refusal">{problem}</span>}
        </div>
      </form>
      {groupBySession(handouts).map((group) => (
        <div className="handout-group" key={group.session}>
          <h3>{sessionLabel(group)} <small>· роздатків {group.items.length}</small></h3>
        <ul className="handout-sent">
          {group.items.map((h) => {
            // Who still has it: the recipients (or the whole party), minus those it was taken from.
            const holders = (h.to.length === 0 ? party : h.to).filter((slug) => !(h.hiddenFrom ?? []).includes(slug));
            return (
              <li key={h.id} className={h.withdrawn === true ? 'withdrawn' : undefined}>
                <b>{h.title}</b> → {recipientsText(h.to)} <small>· {whenText(h.at, now)}</small>
                {h.withdrawn === true ? (
                  <small> · відкликано в усіх</small>
                ) : (
                  <>
                    {(h.hiddenFrom ?? []).length > 0 && <small> · відкликано в: {(h.hiddenFrom ?? []).map(name).join(', ')}</small>}
                    {withdraw !== undefined && (
                      <span className="buttons">
                        <button type="button" onClick={() => withdraw(h.id, [])}>прибрати в усіх</button>
                        {holders.map((slug) => (
                          <button key={slug} type="button" onClick={() => withdraw(h.id, [slug])}>прибрати в {name(slug)}</button>
                        ))}
                      </span>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
        </div>
      ))}
    </section>
  );
}

/**
 * The phone: this player's handouts, newest first and open; the older ones folded. Once
 * there is more than one evening in the list, each one gets its own line (F-170) — with
 * a single game played there is nothing to separate, and a header would be noise.
 */
export function Handouts({ handouts }: { handouts: Handout[] }): JSX.Element | null {
  if (handouts.length === 0) return null;
  const groups = groupBySession(handouts);
  const flat = groups.flatMap((g) => g.items);
  const firstOf = new Map(groups.map((g) => [g.items[0]?.id ?? '', g]));
  return (
    <section className="handouts">
      <h2>Роздатки — {handouts.length}</h2>
      {flat.map((h, i) => (
        <div key={h.id}>
        {groups.length > 1 && firstOf.get(h.id) !== undefined && (
          <h3 className="handout-when">{sessionLabel(firstOf.get(h.id) as HandoutGroup)}</h3>
        )}
        <details className="handout" open={i === 0}>
          <summary>
            {h.title}
            {h.to.length > 0 && <small> · лише тобі{h.to.length > 1 ? ` і ще ${h.to.length - 1}` : ''}</small>}
          </summary>
          {h.picture !== undefined && (
            <img className="handout-picture" src={`/api/handout/picture?id=${encodeURIComponent(h.id)}`} alt={h.title} />
          )}
          {h.text !== '' && (h.mono === true ? <pre className="handout-mono">{h.text}</pre> : <p>{h.text}</p>)}
        </details>
        </div>
      ))}
    </section>
  );
}
