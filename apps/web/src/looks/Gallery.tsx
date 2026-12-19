// The look gallery (F-189): sixty looks of one and the same sheet, a tick and a comment on
// each, and a summary file. A tool for the owner, not a part of the table: no socket, no
// event log, nothing from the network.
//
// Generation 2 (F-215): the twenty children bred from the looks the owner ticked live on a
// tab of their own, with the same tick and comment, and the page opens on them — they are
// what there is to look at now.
import { useEffect, useState, type ReactElement } from 'react';
import { LOOK_DATA } from './data.js';
import { PIXEL_CAP, shaderStats } from './shader.js';
import { loadChoices, saveChoices, summaryFileName, summaryText, withChoice, type Choices } from './choices.js';
import { PARENTS } from './evolve/parents.js';
import type { OffspringLook } from './evolve/generation.js';
import type { LookVariant } from './types.js';

type Filter = 'all' | 'shader' | 'plain' | 'liked';
type LookSet = 'first' | 'second';

const browserStore = (): Storage | null => (typeof localStorage === 'undefined' ? null : localStorage);

/** The set named in the address (?set=first), so a reload stays where the owner was. */
function setFromAddress(): LookSet | null {
  if (typeof location === 'undefined') return null;
  const named = new URLSearchParams(location.search).get('set');
  return named === 'first' || named === 'second' ? named : null;
}

/** "GPU sleeps" or how many shaders draw and how fast — the price next to the beauty. */
function Meter(): ReactElement {
  const [text, setText] = useState('GPU спить · жоден шейдер не малює');
  useEffect(() => {
    let last = shaderStats().frames;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const timer = window.setInterval(() => {
      const { frames, drawing, noGpu } = shaderStats();
      const fps = frames - last;
      last = frames;
      if (noGpu) setText('Відеокарти немає · шейдери вимкнено');
      else if (still.matches) setText('Рух вимкнено в системі — шейдери стоять одним кадром, GPU спить');
      else if (drawing === 0) setText('GPU спить · жоден шейдер не малює');
      else setText(`GPU працює · шейдерів на екрані: ${String(drawing)} · ${String(fps)} кадрів/с`);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div className="gal-meter" role="status">
      <span>{text}</span>
      <span className="gal-meter-cap">щільність пікселів ≤ {String(PIXEL_CAP)}×</span>
    </div>
  );
}

function Card({ look, label, from, choice, change }: {
  look: LookVariant;
  /** The number on the card: "07" in the first set, "2·07" in generation 2. */
  label: string;
  /** What the second line under the look tells: the technique taken, or where the traits came from. */
  from: string;
  choice: { liked: boolean; note: string };
  change: (c: { liked?: boolean; note?: string }) => void;
}): ReactElement {
  const { View } = look;
  return (
    <article className={`gal-card${choice.liked ? ' gal-liked' : ''}`} id={`look-${look.id}`} data-look={look.id}>
      <header className="gal-card-head">
        <span className="gal-no">{label}</span>
        <h2>{look.name}</h2>
        <span className={`gal-kind${look.shader ? ' gal-kind-shader' : ''}`}>{look.shader ? 'шейдер' : 'без шейдера'}</span>
      </header>
      <div className={`gal-stage lk-${look.id}`}>
        <View d={LOOK_DATA} />
      </div>
      <p className="gal-idea">{look.idea}</p>
      <p className="gal-from"><b>{from}:</b> {look.borrowed}</p>
      <label className="gal-like">
        <input type="checkbox" checked={choice.liked} onChange={(e) => change({ liked: e.target.checked })} />
        подобається
      </label>
      <textarea
        className="gal-note"
        rows={2}
        placeholder="коментар — що саме подобається чи ні"
        aria-label={`коментар до «${look.name}»`}
        value={choice.note}
        onChange={(e) => change({ note: e.target.value })}
      />
    </article>
  );
}

/** How generation 2 was bred, in the owner's words: who the parents are and what weighs what. */
function Breeding({ looks, offspring }: { looks: LookVariant[]; offspring: OffspringLook[] }): ReactElement {
  const name = (id: string): string => looks.find((l) => l.id === id)?.name ?? id;
  const labels = (kind: OffspringLook['offspring']['kind']): string => {
    const these = offspring.filter((o) => o.offspring.kind === kind).map((o) => o.label);
    return these.length <= 1 ? (these[0] ?? '') : `${these[0] ?? ''}–${these.at(-1) ?? ''}`;
  };
  return (
    <section className="gal-gen">
      <p>Батьки — вісім варіантів, які сподобались, кожен із вагою за коментарем:</p>
      <ul>
        {PARENTS.map((p) => <li key={p.id}><b>{name(p.id)}</b> — {p.why}</li>)}
      </ul>
      <p>
        <b>{labels('middle')}</b> — середина всіх восьми: кожна риса — та, за яку найбільше зважених голосів; кольори, кути
        й розміри — зважене середнє. <b>{labels('variation')}</b> — варіації середини: у кожній змінено одну-дві риси.{' '}
        <b>{labels('cross')}</b> — схрещування двох батьків (кого взяти, вирішує вага) з невеликими мутаціями. У кожному
        тримаються уроки першого набору: скло й голий текст не стоять над шейдером, кнопки мають хід, текст читається.
        Під кожним написано, від кого яка риса. Набір той самий при кожному відкритті.
      </p>
    </section>
  );
}

export function Gallery({ looks, offspring = [], seed = 0, startWith }: {
  looks: LookVariant[];
  /** Generation 2 (F-215); without it the page is the sixty alone, as F-189 made it. */
  offspring?: OffspringLook[];
  /** The seed generation 2 was bred with, for the summary. */
  seed?: number;
  startWith?: LookSet;
}): ReactElement {
  const [choices, setChoices] = useState<Choices>(() => {
    const store = browserStore();
    return store === null ? {} : loadChoices(store);
  });
  const [set, setSet] = useState<LookSet>(() => {
    const wanted = startWith ?? setFromAddress() ?? 'second';
    return wanted === 'second' && offspring.length > 0 ? 'second' : 'first';
  });
  const [filter, setFilter] = useState<Filter>('all');
  useEffect(() => {
    const store = browserStore();
    if (store !== null) saveChoices(store, choices);
  }, [choices]);

  const current: LookVariant[] = set === 'second' ? offspring : looks;
  const label = (look: LookVariant): string => {
    const child = offspring.find((o) => o.id === look.id);
    return child?.label ?? String(looks.indexOf(look) + 1).padStart(2, '0');
  };
  const liked = current.filter((l) => choices[l.id]?.liked === true).length;
  const shaders = current.filter((l) => l.shader).length;
  const shown = current.filter((l) =>
    filter === 'all' || (filter === 'shader' && l.shader) || (filter === 'plain' && !l.shader) || (filter === 'liked' && choices[l.id]?.liked === true));

  const saveSummary = (): void => {
    const now = new Date();
    const url = URL.createObjectURL(new Blob([summaryText(choices, looks, now, offspring, seed)], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = summaryFileName(now);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const tab = (value: Filter, text: string): ReactElement => (
    <button type="button" className="gal-filter" aria-pressed={filter === value} onClick={() => setFilter(value)}>{text}</button>
  );
  const pick = (value: LookSet, text: string): ReactElement => (
    <button
      type="button"
      className="gal-set"
      aria-pressed={set === value}
      onClick={() => {
        setSet(value);
        setFilter('all');
        history.replaceState(null, '', `${location.pathname}?set=${value}`);
      }}
    >
      {text}
    </button>
  );

  return (
    <div className="gal">
      <header className="gal-head">
        <h1>{set === 'second' ? `Вигляди Holotable: покоління 2 — ${String(offspring.length)} нащадків` : `Вигляди Holotable: ${String(looks.length)} варіантів`}</h1>
        {offspring.length > 0 && (
          <div className="gal-sets">
            {pick('second', `Покоління 2 · ${String(offspring.length)}`)}
            {pick('first', `Перший набір · ${String(looks.length)}`)}
          </div>
        )}
        <p>
          Той самий лист — {LOOK_DATA.name}, {LOOK_DATA.className} {String(LOOK_DATA.level)} — у кожному варіанті. Момент
          вечора теж однаковий: {String(LOOK_DATA.hp.now)} з {String(LOOK_DATA.hp.max)} ХП, {String(LOOK_DATA.force.now)} з{' '}
          {String(LOOK_DATA.force.max)} поінтів Сили. Порівнюєш вигляд, а не вміст.
        </p>
        <p>
          Став галочку на тих, що подобаються, і пиши коментар. Вибір живе в цьому браузері й переживає
          перезавантаження; «Забрати підсумок» зберігає його файлом. Жоден варіант не потрапить у застосунок без твого слова.
        </p>
        {set === 'second' && <Breeding looks={looks} offspring={offspring} />}
        <div className="gal-tools">
          {tab('all', `усі ${String(current.length)}`)}
          {tab('shader', `з шейдером ${String(shaders)}`)}
          {tab('plain', `без шейдера ${String(current.length - shaders)}`)}
          {tab('liked', `подобаються ${String(liked)}`)}
          <button type="button" className="gal-save" onClick={saveSummary}>Забрати підсумок</button>
        </div>
      </header>
      <Meter />
      <nav className="gal-index" aria-label="усі варіанти">
        {current.map((l) => (
          <a key={l.id} href={`#look-${l.id}`} className={choices[l.id]?.liked === true ? 'gal-index-liked' : undefined}>
            {label(l)} {l.name}{choices[l.id]?.liked === true ? ' ✓' : ''}
          </a>
        ))}
      </nav>
      <main className="gal-list">
        {shown.length === 0 && <p className="gal-empty">Тут поки порожньо — жодної галочки.</p>}
        {shown.map((look) => (
          <Card
            key={look.id}
            look={look}
            label={label(look)}
            from={set === 'second' ? 'Походження' : 'Прийом'}
            choice={choices[look.id] ?? { liked: false, note: '' }}
            change={(c) => setChoices((before) => withChoice(before, look.id, c))}
          />
        ))}
      </main>
    </div>
  );
}
