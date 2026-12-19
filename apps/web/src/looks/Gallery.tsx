// The look gallery (F-189): sixty looks of one and the same sheet, a tick and a comment on
// each, and a summary file. A tool for the owner, not a part of the table: no socket, no
// event log, nothing from the network.
import { useEffect, useState, type ReactElement } from 'react';
import { LOOK_DATA } from './data.js';
import { PIXEL_CAP, shaderStats } from './shader.js';
import { loadChoices, saveChoices, summaryFileName, summaryText, withChoice, type Choices } from './choices.js';
import type { LookVariant } from './types.js';

type Filter = 'all' | 'shader' | 'plain' | 'liked';

const browserStore = (): Storage | null => (typeof localStorage === 'undefined' ? null : localStorage);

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

function Card({ look, n, choice, change }: {
  look: LookVariant;
  n: number;
  choice: { liked: boolean; note: string };
  change: (c: { liked?: boolean; note?: string }) => void;
}): ReactElement {
  const { View } = look;
  return (
    <article className={`gal-card${choice.liked ? ' gal-liked' : ''}`} id={`look-${look.id}`} data-look={look.id}>
      <header className="gal-card-head">
        <span className="gal-no">{String(n).padStart(2, '0')}</span>
        <h2>{look.name}</h2>
        <span className={`gal-kind${look.shader ? ' gal-kind-shader' : ''}`}>{look.shader ? 'шейдер' : 'без шейдера'}</span>
      </header>
      <div className={`gal-stage lk-${look.id}`}>
        <View d={LOOK_DATA} />
      </div>
      <p className="gal-idea">{look.idea}</p>
      <p className="gal-from"><b>Прийом:</b> {look.borrowed}</p>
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

export function Gallery({ looks }: { looks: LookVariant[] }): ReactElement {
  const [choices, setChoices] = useState<Choices>(() => {
    const store = browserStore();
    return store === null ? {} : loadChoices(store);
  });
  const [filter, setFilter] = useState<Filter>('all');
  useEffect(() => {
    const store = browserStore();
    if (store !== null) saveChoices(store, choices);
  }, [choices]);

  const liked = looks.filter((l) => choices[l.id]?.liked === true).length;
  const shaders = looks.filter((l) => l.shader).length;
  const shown = looks.filter((l) =>
    filter === 'all' || (filter === 'shader' && l.shader) || (filter === 'plain' && !l.shader) || (filter === 'liked' && choices[l.id]?.liked === true));

  const saveSummary = (): void => {
    const now = new Date();
    const url = URL.createObjectURL(new Blob([summaryText(choices, looks, now)], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = summaryFileName(now);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const tab = (value: Filter, label: string): ReactElement => (
    <button type="button" className="gal-filter" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>
  );

  return (
    <div className="gal">
      <header className="gal-head">
        <h1>Вигляди Holotable: {String(looks.length)} варіантів</h1>
        <p>
          Той самий лист — {LOOK_DATA.name}, {LOOK_DATA.className} {String(LOOK_DATA.level)} — у кожному варіанті. Момент
          вечора теж однаковий: {String(LOOK_DATA.hp.now)} з {String(LOOK_DATA.hp.max)} ХП, {String(LOOK_DATA.force.now)} з{' '}
          {String(LOOK_DATA.force.max)} поінтів Сили. Порівнюєш вигляд, а не вміст.
        </p>
        <p>
          Став галочку на тих, що подобаються, і пиши коментар. Вибір живе в цьому браузері й переживає
          перезавантаження; «Забрати підсумок» зберігає його файлом. Жоден варіант не потрапить у застосунок без твого слова.
        </p>
        <div className="gal-tools">
          {tab('all', `усі ${String(looks.length)}`)}
          {tab('shader', `з шейдером ${String(shaders)}`)}
          {tab('plain', `без шейдера ${String(looks.length - shaders)}`)}
          {tab('liked', `подобаються ${String(liked)}`)}
          <button type="button" className="gal-save" onClick={saveSummary}>Забрати підсумок</button>
        </div>
      </header>
      <Meter />
      <nav className="gal-index" aria-label="усі варіанти">
        {looks.map((l, i) => (
          <a key={l.id} href={`#look-${l.id}`} className={choices[l.id]?.liked === true ? 'gal-index-liked' : undefined}>
            {String(i + 1).padStart(2, '0')} {l.name}{choices[l.id]?.liked === true ? ' ✓' : ''}
          </a>
        ))}
      </nav>
      <main className="gal-list">
        {shown.length === 0 && <p className="gal-empty">Тут поки порожньо — жодної галочки.</p>}
        {shown.map((look) => (
          <Card
            key={look.id}
            look={look}
            n={looks.indexOf(look) + 1}
            choice={choices[look.id] ?? { liked: false, note: '' }}
            change={(c) => setChoices((before) => withChoice(before, look.id, c))}
          />
        ))}
      </main>
    </div>
  );
}
