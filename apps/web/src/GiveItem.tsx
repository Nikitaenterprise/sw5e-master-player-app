// The GM gives a thing to a character, or takes one back (F-158).
//
// One window for every place the GM reaches for it: a row of the items catalogue, the
// "+" on a character's card, the things tab. What can be given: a thing from the book
// (found in English or by its glossary word), a homebrew item with its effects, slot or
// throw (the items editor describes those), or any other thing by its name — a pipe, a
// letter — which is then just a thing in the inventory. What is given is a line in the
// log (`holotableItemsAdded`); what is taken back is counted as gone (`holotableItemsUsed`).
import { useEffect, useMemo, useState, type JSX } from 'react';
import { itemKey, type CatalogRow, type HomebrewDef, type InventoryRow, type StorySource } from '@holotable/protocol';
import { thingName, useTerm } from './terms.js';

/** One suggestion of the search: what it is called in the book or the file, and where from. */
export interface Thing {
  /** The name it is stored by: the book's English, or the homebrew item's own name. */
  name: string;
  /** What the table reads: the glossary word with the English beside it. */
  shown: string;
  /** F-188: the story source means a thing out of a machine block of his own session file. */
  from: 'хомбрю' | 'книга' | 'із сюжету';
  /** F-188: which of his files it stands in, so two sessions do not look alike. */
  file?: string;
}

const SHOWN = 8;

/** Things matching a search, homebrew first (they are the table's own), then the book. */
export function findThings(
  q: string,
  homebrew: Record<string, HomebrewDef>,
  books: CatalogRow[],
  shown: (english: string) => string,
  /** F-188: the things of his own story blocks, so the list fills up with them too. */
  story: StorySource[] = [],
): Thing[] {
  const wanted = q.trim().toLowerCase();
  if (wanted.length < 2) return [];
  const out: Thing[] = [];
  const seen = new Set<string>();
  const push = (name: string, from: Thing['from'], file?: string): void => {
    const key = itemKey(name);
    if (seen.has(key)) return;
    const label = shown(name);
    if (!name.toLowerCase().includes(wanted) && !label.toLowerCase().includes(wanted)) return;
    seen.add(key);
    out.push({ name, shown: label, from, ...(file === undefined ? {} : { file }) });
  };
  for (const name of Object.keys(homebrew)) push(name, 'хомбрю');
  for (const { file, row } of story) if (row.kind === 'item') push(row.name, 'із сюжету', file);
  for (const row of books) push(row.name, 'книга');
  // His own things first, always: the table's own are few, and a book full of "Crystal …"
  // must not push Nigra's crystal off the list. Within each: the name itself, then names
  // that start with it, then the rest.
  const rank = (t: Thing): number => {
    const words = [t.name.toLowerCase(), t.shown.toLowerCase()];
    if (words.some((w) => w === wanted)) return 0;
    if (words.some((w) => w.startsWith(wanted))) return 1;
    return 2;
  };
  return out.sort((a, b) => Number(a.from === 'книга') - Number(b.from === 'книга') || rank(a) - rank(b)).slice(0, SHOWN);
}

export function GiveItem({
  party,
  fixed,
  initial = '',
  homebrew,
  initialBooks,
  initialStory,
  inventoryOf,
  give,
  take,
  credits,
  close,
}: {
  /** Who can receive: slug and the name the table uses. */
  party: { slug: string; name: string }[];
  /** Opened from a character's card or tab: only this character. */
  fixed?: string;
  /** Opened from the catalogue: this thing, already chosen. */
  initial?: string;
  homebrew: Record<string, HomebrewDef>;
  /** The book's items, given at once — for a test; otherwise fetched. */
  initialBooks?: CatalogRow[];
  /** His own things out of the story blocks, given at once — for a test; otherwise fetched. */
  initialStory?: StorySource[];
  /** What a character carries now, for taking things back. */
  inventoryOf: (slug: string) => InventoryRow[];
  give: (slug: string, thing: string, count: number) => void;
  take: (slug: string, key: string, thing: string, count: number) => void;
  /** A character's credits now, and giving (positive) or taking (negative) some (F-159). */
  credits?: { of: (slug: string) => number; change: (slug: string, delta: number) => void };
  close: () => void;
}): JSX.Element {
  const term = useTerm();
  const [books, setBooks] = useState<CatalogRow[]>(initialBooks ?? []);
  const [story, setStory] = useState<StorySource[]>(initialStory ?? []);
  const [q, setQ] = useState('');
  const [chosen, setChosen] = useState(initial);
  const [who, setWho] = useState(fixed ?? party[0]?.slug ?? '');
  const [count, setCount] = useState('1');
  const [given, setGiven] = useState<string | null>(null);
  const [sum, setSum] = useState('');

  useEffect(() => {
    if (initialBooks !== undefined) return;
    fetch('/api/catalog?of=items')
      .then((r) => r.json() as Promise<CatalogRow[]>)
      .then(setBooks)
      .catch(() => setBooks([]));
  }, [initialBooks]);

  // F-188: the things he wrote into his own session files. Served to this computer only
  // (F-161), so no phone can see a thing the party has not been handed yet.
  useEffect(() => {
    if (initialStory !== undefined) return;
    fetch('/api/story/own')
      .then((r) => r.json() as Promise<{ sources?: StorySource[] }>)
      .then((got) => setStory(got.sources ?? []))
      .catch(() => setStory([]));
  }, [initialStory]);

  const shown = (english: string): string => thingName(term, english);
  const found = useMemo(
    () => findThings(q, homebrew, books, (english) => thingName(term, english), story),
    [q, homebrew, books, story, term],
  );
  const typedNew = q.trim() !== '' && !found.some((t) => itemKey(t.name) === itemKey(q));
  const n = Math.max(1, Math.floor(Number(count) || 1));
  const whoName = party.find((p) => p.slug === who)?.name ?? who;
  const carried = who === '' ? [] : inventoryOf(who).filter((r) => r.left > 0);

  const doGive = (): void => {
    if (chosen.trim() === '' || who === '') return;
    give(who, chosen.trim(), n);
    setGiven(`${whoName}: ${shown(chosen.trim())} ×${String(n)}`);
    setChosen('');
    setQ('');
    setCount('1');
  };

  return (
    <div className="give-overlay" role="dialog" aria-label="Видати річ">
      <section className="give ds-panel">
        <header>
          <h2>{fixed === undefined ? 'Видати річ' : `Речі — ${whoName}`}</h2>
          <button type="button" className="give-close" onClick={close} aria-label="Закрити">×</button>
        </header>

        {fixed === undefined && (
          <label className="roll-field">
            <span>Кому</span>
            <select value={who} onChange={(ev) => setWho(ev.target.value)}>
              {party.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
            </select>
          </label>
        )}

        {chosen === '' ? (
          <>
            <label className="roll-field">
              <span>Що — з книги, з хомбрю, зі сюжету або будь-що своєю назвою</span>
              <input type="search" value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="медпак, граната, люлька…" autoFocus />
            </label>
            <ul className="give-found">
              {found.map((t) => (
                <li key={`${t.from}-${t.name}`}>
                  <button type="button" onClick={() => setChosen(t.name)}>{t.shown}</button>
                  {/* Where the row came from (F-188), in the row itself. */}
                  <small>{t.from}{t.from === 'із сюжету' && t.file !== undefined ? ` · ${t.file}` : ''}</small>
                </li>
              ))}
              {typedNew && (
                <li>
                  <button type="button" onClick={() => setChosen(q.trim())}>Нова річ «{q.trim()}»</button>
                  <small>просто річ у списку</small>
                </li>
              )}
            </ul>
            <p className="hint">
              Щоб річ щось давала — ефект, кидок, слот, частина зброї, — опиши її в{' '}
              <a href="/?as=gm&view=items">редакторі предметів</a>, і вона зʼявиться тут як «хомбрю».
            </p>
          </>
        ) : (
          <div className="give-chosen">
            <p>
              <b>{shown(chosen)}</b>
              <button type="button" onClick={() => setChosen('')}>інша річ</button>
            </p>
            <label className="roll-field">
              <span>Скільки</span>
              <input type="number" min={1} value={count} onChange={(ev) => setCount(ev.target.value)} />
            </label>
            <button type="button" className="give-do" onClick={doGive}>видати {whoName}</button>
          </div>
        )}
        {given !== null && <p className="give-done">Видано — {given}</p>}

        {credits !== undefined && who !== '' && (() => {
          const now = credits.of(who);
          const amount = Math.max(0, Math.floor(Number(sum) || 0));
          return (
            <div className="give-credits">
              <h3>Кредити: <b>{now}</b></h3>
              <label className="roll-field">
                <span>Сума</span>
                <input type="number" min={1} value={sum} onChange={(ev) => setSum(ev.target.value)} placeholder="100" />
              </label>
              <button type="button" disabled={amount === 0} onClick={() => { credits.change(who, amount); setSum(''); }}>видати</button>
              <button type="button" disabled={amount === 0 || amount > now} onClick={() => { credits.change(who, -amount); setSum(''); }}>забрати</button>
            </div>
          );
        })()}

        {carried.length > 0 && (
          <>
            <h3>Що зараз у {whoName}</h3>
            <ul className="inventory">
              {carried.map((r) => (
                <li key={r.key}>
                  <span className="name">{shown(r.name)}</span>
                  <b className="left">×{r.left}</b>
                  <span className="buttons">
                    <button type="button" title="забрати одну" onClick={() => take(who, r.key, r.name, 1)}>−1</button>
                    <button type="button" title="забрати все" onClick={() => take(who, r.key, r.name, r.left)}>забрати все</button>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
