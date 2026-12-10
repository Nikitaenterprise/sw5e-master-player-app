// The GM raises a level (F-136): /?as=gm&view=level&who=<slug>
//
// One screen with every choice this level takes — the hit die, the improvement or a feat,
// the archetype, new powers and maneuvers — and "Confirm", which stays grey and says what
// is missing until everything required is chosen. The plan comes from the server (the
// engine works out the sheet one level up); the check is the protocol's, the same one
// the server refuses with. The write is F-135's: one log line, one undo for the level.
//
// The hit die is rolled by a person and typed in (ADR 0007); "take the average" is a
// button of its own, the book's other way.
import { useEffect, useState, type JSX } from 'react';
import { levelUpMissing, type LevelUpChoice, type LevelUpPlan, type RawChoice, type SheetSummary, type TermKind } from '@holotable/protocol';

const ABILITIES: [string, string][] = [
  ['Strength', 'Сила'], ['Dexterity', 'Спритність'], ['Constitution', 'Статура'],
  ['Intelligence', 'Інтелект'], ['Wisdom', 'Мудрість'], ['Charisma', 'Харизма'],
];

const signed = (n: number): string => (n >= 0 ? `+${n}` : String(n));

/** The page: fetches the plan, and fetches it again when the sheet changes (a level written). */
export function LevelUpPage({
  who,
  name,
  sheet,
  term,
  write,
}: {
  who: string;
  name: string;
  sheet: SheetSummary | undefined;
  term: (kind: TermKind, english: string) => string;
  write: (choice: RawChoice) => void;
}): JSX.Element {
  const [plan, setPlan] = useState<LevelUpPlan | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const level = sheet?.classes?.[0]?.levels;
  useEffect(() => {
    fetch(`/api/level?who=${encodeURIComponent(who)}&class=0`)
      .then(async (r) => {
        const body = await r.json() as { plan?: LevelUpPlan; error?: string };
        if (body.plan === undefined) setProblem(body.error ?? 'сервер не дав плану рівня');
        else { setPlan(body.plan); setProblem(null); }
      })
      .catch((e: unknown) => setProblem(String((e as Error).message ?? e)));
  }, [who, level]);

  return (
    <section className="level-up">
      <p><a href="/?as=gm">← до екрана майстра</a></p>
      {sent !== null && level !== undefined && sent === `${level}` && (
        <p className="saved">Записано в лист: {name} тепер {level} рівня. Відкотити — у «Що сталося» на екрані майстра.</p>
      )}
      {problem !== null && <p className="refusal">{problem}</p>}
      {plan === null ? (
        problem === null && <p className="hint">Беру в сервера, що дає рівень…</p>
      ) : (
        <LevelUpForm
          key={`${who}-${plan.gain.level}`}
          plan={plan}
          name={name}
          term={term}
          confirm={(choice) => {
            setSent(`${plan.gain.level}`);
            write(choice);
          }}
        />
      )}
    </section>
  );
}

/** The form itself — pure on its inputs, so a test can draw it. */
export function LevelUpForm({
  plan,
  name,
  term,
  confirm,
  initial = {},
}: {
  plan: LevelUpPlan;
  name: string;
  term: (kind: TermKind, english: string) => string;
  confirm: (choice: LevelUpChoice) => void;
  /** For a test: the form as if these were already chosen. */
  initial?: Partial<LevelUpChoice>;
}): JSX.Element {
  const gain = plan.gain;
  const faces = gain.hitDie?.faces ?? 0;
  const [hp, setHp] = useState<string>(initial.hitPoints === undefined ? '' : String(initial.hitPoints));
  const [mode, setMode] = useState<'abilities' | 'feat'>(initial.improvement !== undefined && 'feat' in initial.improvement ? 'feat' : 'abilities');
  const [abilities, setAbilities] = useState<Record<string, number>>(
    initial.improvement !== undefined && 'abilities' in initial.improvement ? initial.improvement.abilities : {},
  );
  const [feat, setFeat] = useState<string>(initial.improvement !== undefined && 'feat' in initial.improvement ? initial.improvement.feat : '');
  const [archetype, setArchetype] = useState<string>(initial.archetype ?? '');
  const [powers, setPowers] = useState<string[]>(initial.powers ?? []);
  const [maneuvers, setManeuvers] = useState<string[]>(initial.maneuvers ?? []);
  const [filter, setFilter] = useState('');

  const choice: LevelUpChoice = {
    kind: 'level-up',
    classIndex: plan.classIndex,
    hitPoints: Number(hp),
    ...(plan.improvement ? { improvement: mode === 'feat' ? { feat } : { abilities } } : {}),
    ...(plan.archetypes !== null && archetype !== '' ? { archetype } : {}),
    ...(powers.length > 0 ? { powers } : {}),
    ...(maneuvers.length > 0 ? { maneuvers } : {}),
  };
  const missing = levelUpMissing(plan, choice);
  const toggle = (list: string[], set: (l: string[]) => void, item: string, limit: number): void => {
    if (list.includes(item)) set(list.filter((x) => x !== item));
    else if (list.length < limit) set([...list, item]);
  };
  const matches = (text: string): boolean => filter.trim() === '' || text.toLowerCase().includes(filter.trim().toLowerCase());

  return (
    <div className="level-form">
      <h2>{name}: {term('class', plan.className)} {gain.level - 1} → {gain.level}</h2>
      <p className="hint">Рівень персонажа {gain.totalLevel}. Що дає рівень за книгою — нижче; вибери все, що він просить, і підтверди.</p>

      <section>
        <h3>Що дає рівень</h3>
        <ul>
          {gain.proficiencyBonus.to !== gain.proficiencyBonus.from && (
            <li>Бонус майстерності {signed(gain.proficiencyBonus.from)} → {signed(gain.proficiencyBonus.to)}</li>
          )}
          {gain.features.map((f) => (
            <li key={`${f.from}-${f.name}`}>{f.name} <small>· {f.from}{f.again === true ? ' · посилюється' : ''}</small></li>
          ))}
          {gain.changes.map((c) => <li key={c.label}>{c.label}: {c.from} → {c.to}</li>)}
        </ul>
      </section>

      <section>
        <h3>Хіти: кубик d{faces}</h3>
        <p className="hint">Кинь d{faces} і впиши, що випало. Модифікатор Статури до максимуму ХП додасть рушій.</p>
        <div className="add">
          <input type="number" min={1} max={faces} value={hp} onChange={(e) => setHp(e.target.value)} aria-label={`Що випало на d${faces}`} placeholder={`d${faces}`} />
          <button type="button" onClick={() => setHp(String(gain.hitDie?.average ?? ''))}>
            взяти середнє ({gain.hitDie?.average})
          </button>
        </div>
      </section>

      {plan.improvement && (
        <section>
          <h3>Приріст характеристик — або риса</h3>
          <div className="buttons">
            <button type="button" aria-pressed={mode === 'abilities'} onClick={() => setMode('abilities')}>+2 до характеристик</button>
            <button type="button" aria-pressed={mode === 'feat'} onClick={() => setMode('feat')}>риса замість приросту</button>
          </div>
          {mode === 'abilities' ? (
            <div className="level-abilities">
              {ABILITIES.map(([key, uk]) => {
                const add = abilities[key] ?? 0;
                const score = plan.abilityScores[key] ?? 0;
                const total = Object.values(abilities).reduce((s, v) => s + v, 0);
                return (
                  <div key={key} className="level-ability">
                    <span>{uk}</span>
                    <b>{score}{add > 0 ? ` → ${score + add}` : ''}</b>
                    <button type="button" disabled={add === 0} onClick={() => setAbilities({ ...abilities, [key]: add - 1 })} aria-label={`${uk} −1`}>−</button>
                    <button type="button" disabled={total >= 2 || score + add >= 20} onClick={() => setAbilities({ ...abilities, [key]: add + 1 })} aria-label={`${uk} +1`}>+</button>
                  </div>
                );
              })}
            </div>
          ) : (
            <label className="level-select">
              Риса:{' '}
              <select value={feat} onChange={(e) => setFeat(e.target.value)}>
                <option value="">— вибери —</option>
                {plan.feats.map((f) => (
                  <option key={f.name} value={f.name}>{term('feat', f.name)}{f.prerequisite === undefined ? '' : ` (вимога: ${f.prerequisite})`}</option>
                ))}
              </select>
            </label>
          )}
        </section>
      )}

      {plan.archetypes !== null && (
        <section>
          <h3>Архетип</h3>
          <label className="level-select">
            <select value={archetype} onChange={(e) => setArchetype(e.target.value)}>
              <option value="">— вибери —</option>
              {plan.archetypes.map((a) => <option key={a} value={a}>{term('archetype', a)}</option>)}
            </select>
          </label>
        </section>
      )}

      {(plan.powers !== null || plan.maneuvers !== null) && (
        <input className="level-filter" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Пошук за назвою…" aria-label="Пошук сили чи маневру" />
      )}

      {plan.powers !== null && (
        <section>
          <h3>
            Нові {plan.powers.kind === 'force' ? 'сили' : 'техніки'}: вибрано {powers.length} з {plan.powers.count}
            <small> · до {plan.powers.maxLevel} рівня · {plan.powers.where === 'class' ? term('class', plan.powers.source) : term('archetype', plan.powers.source)}</small>
          </h3>
          <div className="level-options">
            {plan.powers.options.filter((p) => powers.includes(p.name) || matches(`${p.name} ${term('power', p.name)}`)).map((p) => (
              <label key={p.name}>
                <input type="checkbox" checked={powers.includes(p.name)} onChange={() => toggle(powers, setPowers, p.name, plan.powers?.count ?? 0)} />
                {term('power', p.name)} <small>· {p.level === 0 ? 'за бажанням' : `${p.level} рівень`}{p.alignment !== 'none' && p.alignment !== 'universal' ? ` · ${p.alignment}` : ''}</small>
              </label>
            ))}
          </div>
        </section>
      )}

      {plan.maneuvers !== null && (
        <section>
          <h3>Нові маневри: вибрано {maneuvers.length} з {plan.maneuvers.count}</h3>
          <div className="level-options">
            {plan.maneuvers.options.filter((m) => maneuvers.includes(m.name) || matches(`${m.name} ${term('maneuver', m.name)}`)).map((m) => (
              <label key={m.name}>
                <input type="checkbox" checked={maneuvers.includes(m.name)} onChange={() => toggle(maneuvers, setManeuvers, m.name, plan.maneuvers?.count ?? 0)} />
                {term('maneuver', m.name)} <small>· {m.type}</small>
              </label>
            ))}
          </div>
        </section>
      )}

      <section className="level-confirm">
        {missing.length > 0 && (
          <ul className="level-missing">
            {missing.map((m) => <li key={m}>Бракує: {m}</li>)}
          </ul>
        )}
        <button type="button" disabled={missing.length > 0} onClick={() => confirm(choice)}>
          Підтвердити: {name} → {gain.level} рівень
        </button>
      </section>
    </div>
  );
}
