// The glossary editor (F-033): English and Ukrainian side by side, edited in place.
//
// Each word is saved when the field is left or Enter is pressed, written to
// state/i18n/uk/terms.json by the server, and sent to every screen at once — so a
// word changed here changes on the players' phones too. An empty field removes the
// word, and the term goes back to English.
import { useEffect, useState, type JSX } from 'react';
import type { GlossaryRow, TermKind } from '@holotable/protocol';

export const KIND_LABELS: Record<TermKind, string> = {
  ability: 'характеристика',
  skill: 'навичка',
  condition: 'умова',
  damage: 'тип шкоди',
  property: 'властивість зброї',
  species: 'вид',
  class: 'клас',
  archetype: 'архетип',
  weapon: 'зброя',
  maneuver: 'маневр',
  power: 'сила',
  feat: 'риса',
  background: 'передісторія',
  item: 'предмет',
  monster: 'істота',
  deployment: 'посада на кораблі',
  'starship-size': 'розмір корабля',
  'starship-weapon': 'корабельна зброя',
  technique: 'прийом посади',
  venture: 'авантюра',
  'ship-action': 'дія в космічному бою',
  feature: 'здібність',
  language: 'мова',
  alignment: 'світогляд',
  proficiency: 'володіння',
  'ship-system': 'система корабля',
  'ship-skill': 'навичка корабля',
  'ship-role': 'роль корабля',
};

/** Rows in the order the GM needs them: untranslated terms from the sheets first. */
export function orderRows(rows: GlossaryRow[], glossary: Record<string, string>): GlossaryRow[] {
  const rank = (r: GlossaryRow): number => (glossary[r.key] === undefined ? (r.onSheets ? 0 : 2) : 1);
  return [...rows].sort((a, b) => rank(a) - rank(b) || a.kind.localeCompare(b.kind) || a.english.localeCompare(b.english));
}

export function GlossaryEditor({
  rows,
  glossary,
  save,
  demo = false,
  found = { q: '', rows: [] },
  searchAll,
  initialQuery = '',
}: {
  rows: GlossaryRow[];
  glossary: Record<string, string>;
  save: (key: string, value: string) => void;
  /** Compendium-wide matches for the current search (F-052). */
  found?: { q: string; rows: GlossaryRow[] };
  /** Ask the server for compendium-wide matches. */
  searchAll?: (q: string) => void;
  /** What the search box starts with. */
  initialQuery?: string;
  /** In the demo the glossary is still the real file — say so (F-037 keeps only sessions apart). */
  demo?: boolean;
}): JSX.Element {
  const [query, setQuery] = useState(initialQuery);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const missingOnSheets = rows.filter((r) => r.onSheets && glossary[r.key] === undefined).length;
  const q = query.trim().toLowerCase();
  // Beyond the glossary: the whole compendium, asked of the server as the GM types.
  useEffect(() => {
    if (searchAll === undefined || q.length < 2) return;
    const timer = setTimeout(() => searchAll(q), 250);
    return () => clearTimeout(timer);
    // Only the words typed: `searchAll` is new on every drawing, and its answer draws again —
    // listed here, it would ask the server four times a second for ever.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [q]);
  const known = new Set(rows.map((r) => r.key));
  const extra = found.q === q ? found.rows.filter((r) => !known.has(r.key)) : [];
  const shown = orderRows([...rows, ...extra], glossary)
    .filter((r) => !onlyMissing || glossary[r.key] === undefined)
    .filter((r) => q === '' || r.english.toLowerCase().includes(q) || (glossary[r.key] ?? '').toLowerCase().includes(q));

  return (
    <section className="glossary">
      <h2>Глосарій — {Object.keys(glossary).length} слів</h2>
      <p className="hint">
        Англійське ліворуч — як у книгах, українське праворуч — як за столом. Зміни зберігаються, щойно
        вийдеш із поля або натиснеш Enter, і одразу видно на всіх екранах. Порожнє поле — термін знову
        англійською. Файл: <code>state/i18n/uk/terms.json</code>.
      </p>
      {demo && (
        <p className="refusal">
          Це демо, але глосарій — справжній: слово, змінене тут, лишиться у файлі й після демо.
        </p>
      )}
      {missingOnSheets > 0 && (
        <p className="refusal">Не перекладено з листів пʼятьох: {missingOnSheets}. Вони вгорі списку.</p>
      )}
      <div className="glossary-tools">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="пошук" aria-label="Пошук у глосарії" />
        <label>
          <input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} /> лише
          неперекладені
        </label>
        <span className="hint">
          показано {shown.length} з {rows.length}
          {extra.length > 0 ? ` · ще ${extra.length} з усього компендіуму` : ''}
        </span>
      </div>
      <table className="glossary-table">
        <tbody>
          {shown.slice(0, 400).map((r) => (
            <Row key={r.key} row={r} word={glossary[r.key] ?? ''} save={save} />
          ))}
        </tbody>
      </table>
      {shown.length > 400 && <p className="hint">Ще {shown.length - 400} — звузь пошук.</p>}
    </section>
  );
}

function Row({ row, word, save }: { row: GlossaryRow; word: string; save: (key: string, value: string) => void }): JSX.Element {
  const [draft, setDraft] = useState(word);
  const [last, setLast] = useState(word);
  // The server sent a new word (from this screen or another): show it.
  if (word !== last) {
    setLast(word);
    setDraft(word);
  }
  const commit = (): void => {
    if (draft.trim() !== word) save(row.key, draft);
  };
  return (
    <tr className={word === '' ? (row.onSheets ? 'missing on-sheets' : 'missing') : undefined}>
      <td className="kind">{KIND_LABELS[row.kind] ?? row.kind}</td>
      <td className="english">
        {row.english}
        {row.onSheets && <span className="tag" title="є на листах пʼятьох"> ●</span>}
      </td>
      <td className="word">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
          placeholder="не перекладено"
          aria-label={`Українською: ${row.english}`}
        />
      </td>
    </tr>
  );
}
