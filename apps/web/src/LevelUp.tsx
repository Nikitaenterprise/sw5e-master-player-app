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
import { companionLevelMissing, levelUpMissing, type CompanionLevelChoice, type CompanionLevelPlan, type CompanionSummary, type LevelCallEntry, type LevelUpChoice, type LevelUpPlan, type RawChoice, type SheetSummary, type TermKind } from '@holotable/protocol';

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
  companion,
}: {
  who: string;
  name: string;
  sheet: SheetSummary | undefined;
  term: (kind: TermKind, english: string) => string;
  write: (choice: RawChoice) => void;
  /** The character's companion: its level may want filling after the owner's (F-139). */
  companion?: CompanionSummary;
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
      {companion?.canLevel === true && (
        <p className="level-companion">
          У {name} є компаньйон {companion.name} (рівень {companion.level ?? '?'}).{' '}
          <a href={`/?as=gm&view=level&who=${encodeURIComponent(companion.slug)}&companion=1`}>Заповнити й дроїда →</a>
        </p>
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
  confirmLabel,
}: {
  plan: LevelUpPlan;
  name: string;
  term: (kind: TermKind, english: string) => string;
  confirm: (choice: LevelUpChoice) => void;
  /** For a test: the form as if these were already chosen. */
  initial?: Partial<LevelUpChoice>;
  /** What the button says; the GM writes, a phone sends to the GM (F-137). */
  confirmLabel?: string;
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
          {confirmLabel ?? `Підтвердити: ${name} → ${gain.level} рівень`}
        </button>
      </section>
    </div>
  );
}

/**
 * The level on a phone (F-137): the GM called it, so the same form opens here. Sending is
 * not writing — the GM confirms; until then the player may change the choice and send it
 * again.
 */
export function PhoneLevelUp({
  who,
  name,
  entry,
  term,
  send,
}: {
  who: string;
  name: string;
  entry: LevelCallEntry;
  term: (kind: TermKind, english: string) => string;
  send: (choice: LevelUpChoice) => void;
}): JSX.Element {
  const [plan, setPlan] = useState<LevelUpPlan | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState(entry.status === 'thinking');
  useEffect(() => {
    if (entry.status === 'done') return;
    fetch(`/api/level?who=${encodeURIComponent(who)}&class=0`)
      .then(async (r) => {
        const body = await r.json() as { plan?: LevelUpPlan; error?: string };
        if (body.plan === undefined) setProblem(body.error ?? 'сервер не дав плану рівня');
        else setPlan(body.plan);
      })
      .catch((e: unknown) => setProblem(String((e as Error).message ?? e)));
  }, [who, entry.status]);

  return (
    <section className="level-phone ds-glass">
      <h2>⬆ Новий рівень!</h2>
      {entry.status === 'done' ? (
        <p>Майстер підтвердив — у тебе новий рівень. Числа на листі вже нові.</p>
      ) : (
        <>
          {entry.status === 'chosen' ? (
            <p className="saved">Надіслано майстрові: {entry.text}. Чекай, поки він підтвердить; передумав — зміни й надішли знову.</p>
          ) : (
            <p>Майстер оголосив рівень. Вибери все, що він дає, і надішли майстрові — у лист запише він.</p>
          )}
          {problem !== null && <p className="refusal">{problem}</p>}
          {!open && <button type="button" onClick={() => setOpen(true)}>змінити вибір</button>}
          {open && plan !== null && (
            <LevelUpForm
              plan={plan}
              name={name}
              term={term}
              confirmLabel="Надіслати майстрові"
              confirm={(choice) => {
                send(choice);
                setOpen(false);
              }}
            />
          )}
        </>
      )}
    </section>
  );
}

/**
 * How the level ended, on the phone (F-213). Confirming everyone closes the call in the same
 * moment, so this is the only place the player reads that the level is in the sheet — or
 * that the GM cancelled it. It stays until the player has read it.
 */
export function PhoneLevelOver({
  reason,
  entry,
  dismiss,
}: {
  reason: 'confirmed' | 'cancelled';
  entry: LevelCallEntry;
  dismiss: () => void;
}): JSX.Element {
  const written = reason === 'confirmed' && entry.status === 'done';
  return (
    <section className="level-phone ds-glass">
      <h2>{written ? '⬆ Новий рівень!' : 'Рівень скасовано'}</h2>
      <p>
        {written
          ? 'Майстер підтвердив — у тебе новий рівень. Числа на листі вже нові.'
          : 'Майстер скасував рівень — у лист нічого не записано.'}
      </p>
      <button type="button" onClick={dismiss}>зрозуміло</button>
    </section>
  );
}

/**
 * The GM's side of a level at the table (F-137): call it — for all or for some — then
 * watch who has chosen what, and confirm. Confirming writes everyone who has chosen; who
 * is still thinking stays called.
 */
export function LevelCallDesk({
  party,
  call,
  name,
  start,
  confirm,
  cancel,
}: {
  party: string[];
  call: { at: number; entries: LevelCallEntry[] } | null;
  name: (slug: string) => string;
  start: (characters: string[]) => void;
  confirm: () => void;
  cancel: () => void;
}): JSX.Element {
  const [picked, setPicked] = useState<string[]>([]);
  if (call === null) {
    return (
      <section className="level-desk">
        <h3>Новий рівень за столом</h3>
        <div className="buttons">
          <button type="button" onClick={() => start(party)}>Оголосити рівень усім</button>
          {party.map((slug) => (
            <label key={slug} className="level-pick">
              <input type="checkbox" checked={picked.includes(slug)} onChange={() => setPicked(picked.includes(slug) ? picked.filter((s) => s !== slug) : [...picked, slug])} />
              {name(slug)}
            </label>
          ))}
          <button type="button" disabled={picked.length === 0} onClick={() => start(picked)}>
            Оголосити вибраним ({picked.length})
          </button>
        </div>
      </section>
    );
  }
  const chosen = call.entries.filter((e) => e.status === 'chosen').length;
  const STATUS = { thinking: 'ще думає', chosen: 'вибрав', done: 'записано в лист' } as const;
  return (
    <section className="level-desk on">
      <h3>Рівень оголошено</h3>
      <ul>
        {call.entries.map((e) => (
          <li key={e.character} className={e.status}>
            <b>{name(e.character)}</b> — {STATUS[e.status]}
            {e.text !== undefined && <small> · {e.text}</small>}
          </li>
        ))}
      </ul>
      <div className="buttons">
        <button type="button" disabled={chosen === 0} onClick={confirm}>Підтвердити вибраних ({chosen})</button>
        <button type="button" onClick={() => { if (window.confirm('Скасувати оголошений рівень? У листи нічого не запишеться.')) cancel(); }}>Скасувати</button>
      </div>
    </section>
  );
}

/**
 * A companion's next level (F-139): /?as=gm&view=level&who=<companion>&companion=1. The
 * book's companion table says what the level asks for — the hit die always, an increase,
 * the companion class, a new trait — and the level is written into the companion's own
 * file the F-135 way.
 */
export function CompanionLevelPage({
  who,
  write,
  done,
}: {
  who: string;
  write: (choice: RawChoice) => void;
  /** The companion's level now, as the server last sent it: when it moves, the write landed. */
  done?: number;
}): JSX.Element {
  const [data, setData] = useState<{ plan: CompanionLevelPlan; name: string; ownerName: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState<number | null>(null);
  useEffect(() => {
    fetch(`/api/companion-level?who=${encodeURIComponent(who)}`)
      .then(async (r) => {
        const body = await r.json() as { plan?: CompanionLevelPlan; name?: string; ownerName?: string; error?: string };
        if (body.plan === undefined) { setData(null); setProblem(body.error ?? 'сервер не дав плану рівня'); }
        else { setData({ plan: body.plan, name: body.name ?? who, ownerName: body.ownerName ?? '' }); setProblem(null); }
      })
      .catch((e: unknown) => setProblem(String((e as Error).message ?? e)));
  }, [who, done]);
  return (
    <section className="level-up">
      <p><a href="/?as=gm">← до екрана майстра</a></p>
      {sent !== null && done !== undefined && done >= sent && (
        <p className="saved">Записано в лист компаньйона. Відкотити — у «Що сталося» на екрані майстра.</p>
      )}
      {problem !== null && <p className={sent === null ? 'refusal' : 'hint'}>{problem}</p>}
      {data !== null && (
        <CompanionLevelForm
          key={`${who}-${data.plan.level}`}
          plan={data.plan}
          name={data.name}
          ownerName={data.ownerName}
          confirm={(choice) => {
            setSent(data.plan.level);
            write(choice);
          }}
        />
      )}
    </section>
  );
}

/** The companion's level form — pure on its inputs, so a test can draw it. */
export function CompanionLevelForm({
  plan,
  name,
  ownerName,
  confirm,
  initial = {},
}: {
  plan: CompanionLevelPlan;
  name: string;
  ownerName: string;
  confirm: (choice: CompanionLevelChoice) => void;
  initial?: Partial<CompanionLevelChoice>;
}): JSX.Element {
  const faces = plan.hitDie.faces;
  const [hp, setHp] = useState<string>(initial.hitPoints === undefined ? '' : String(initial.hitPoints));
  const [abilities, setAbilities] = useState<Record<string, number>>(initial.improvement?.abilities ?? {});
  const [companionClass, setCompanionClass] = useState(initial.companionClass ?? '');
  const [trait, setTrait] = useState(initial.trait ?? '');
  const choice: CompanionLevelChoice = {
    kind: 'companion-level',
    hitPoints: Number(hp),
    ...(plan.improvement ? { improvement: { abilities } } : {}),
    ...(plan.companionClass && companionClass.trim() !== '' ? { companionClass: companionClass.trim() } : {}),
    ...(plan.trait && trait.trim() !== '' ? { trait: trait.trim() } : {}),
  };
  const missing = companionLevelMissing(plan, choice);
  const total = Object.values(abilities).reduce((s, v) => s + v, 0);
  return (
    <div className="level-form">
      <h2>{name}: рівень {plan.mode === 'override' ? `${plan.level - 1} → ${plan.level}` : `${plan.level} (бракує кидка)`}</h2>
      <p className="hint">
        {plan.mode === 'override'
          ? `Рівень дроїда вписано в його лист руками, і він головніший за правило; ${ownerName} — ${plan.ownerLevel} рівня, тож дроїд може рости до нього.`
          : `За книгою рівень компаньйона дорівнює рівню господаря (${ownerName}, ${plan.ownerLevel}); бракує лише кидка ХП за ${plan.level} рівень.`}
      </p>
      {plan.features.length > 0 && (
        <section>
          <h3>Що дає рівень</h3>
          <ul>{plan.features.map((f) => <li key={f}>{f}</li>)}</ul>
        </section>
      )}
      <section>
        <h3>Хіти: кубик d{faces}</h3>
        <p className="hint">Кинь d{faces} і впиши, що випало. Модифікатор Статури додасть рушій.</p>
        <div className="add">
          <input type="number" min={1} max={faces} value={hp} onChange={(e) => setHp(e.target.value)} aria-label={`Що випало на d${faces}`} placeholder={`d${faces}`} />
          <button type="button" onClick={() => setHp(String(plan.hitDie.average))}>взяти середнє ({plan.hitDie.average})</button>
        </div>
      </section>
      {plan.improvement && (
        <section>
          <h3>Приріст характеристик: +2 разом</h3>
          <div className="level-abilities">
            {ABILITIES.map(([key, uk]) => {
              const add = abilities[key] ?? 0;
              const score = plan.abilityScores[key] ?? 0;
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
        </section>
      )}
      {plan.companionClass && (
        <section>
          <h3>Клас компаньйона</h3>
          <input className="level-filter" value={companionClass} onChange={(e) => setCompanionClass(e.target.value)} placeholder="назва з книги" aria-label="Клас компаньйона" />
        </section>
      )}
      {plan.trait && (
        <section>
          <h3>Нова риса</h3>
          <input className="level-filter" list="companion-traits" value={trait} onChange={(e) => setTrait(e.target.value)} placeholder="назва з книги" aria-label="Нова риса" />
          <datalist id="companion-traits">{plan.traitHints.map((t) => <option key={t} value={t} />)}</datalist>
        </section>
      )}
      <section className="level-confirm">
        {missing.length > 0 && <ul className="level-missing">{missing.map((m) => <li key={m}>Бракує: {m}</li>)}</ul>}
        <button type="button" disabled={missing.length > 0} onClick={() => confirm(choice)}>
          Підтвердити: {name} → {plan.level} рівень
        </button>
      </section>
    </div>
  );
}
