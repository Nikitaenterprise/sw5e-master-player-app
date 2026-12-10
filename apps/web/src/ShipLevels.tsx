// The ship's tier and the crew's ranks (F-140): two GM pages, one link row on the ship tab.
//
//   /?as=gm&view=tier&who=<ship>       — the ship one tier up: what the book gives, the
//                                        numbers the engine moves, the increase to choose;
//   /?as=gm&view=rank&who=<character>  — one more rank at a deployment: the techniques and
//                                        ventures the rank grants, picked from the book.
//
// Both are written the F-135 way — one log line, one undo in the GM's feed.
import { useEffect, useState, type JSX } from 'react';
import {
  deploymentRankMissing, shipTierMissing,
  type DeploymentRankChoice, type DeploymentRankPlan, type RawChoice, type ShipSummary, type ShipTierChoice, type ShipTierPlan,
} from '@holotable/protocol';

const ABILITIES: [string, string][] = [
  ['Strength', 'Сила'], ['Dexterity', 'Спритність'], ['Constitution', 'Статура'],
  ['Intelligence', 'Інтелект'], ['Wisdom', 'Мудрість'], ['Charisma', 'Харизма'],
];

/** On the ship tab: the tier and each seat's rank, as links to their pages. */
export function ShipLevelLinks({ slug, summary, name }: { slug: string; summary: ShipSummary; name: (slug: string) => string }): JSX.Element {
  return (
    <section className="ship-levels">
      <h3>Тір і ранги</h3>
      <p className="buttons">
        {summary.tier < 5 && (
          <a className="button-like" href={`/?as=gm&view=tier&who=${encodeURIComponent(slug)}`}>
            Підняти тір <small>{summary.tier} → {summary.tier + 1}</small>
          </a>
        )}
        {summary.crew.map((c) => (
          <a key={c.character} className="button-like" href={`/?as=gm&view=rank&who=${encodeURIComponent(c.character)}`}>
            Ранг: {name(c.character)} <small>{c.deployment}</small>
          </a>
        ))}
      </p>
      <p className="hint">Тір купують зусиллями й кредитами, ранг заробляють престижем за сутички (Starships of the Galaxy) — підіймає майстер.</p>
    </section>
  );
}

/** Fetches a plan from the server, and again when `again` changes (a write landed). */
function usePlan<T>(url: string, again: unknown): { data: T | null; problem: string | null } {
  const [data, setData] = useState<T | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    fetch(url)
      .then(async (r) => {
        const body = await r.json() as T & { error?: string };
        if (body.error !== undefined) { setData(null); setProblem(body.error); } else { setData(body); setProblem(null); }
      })
      .catch((e: unknown) => setProblem(String((e as Error).message ?? e)));
  }, [url, again]);
  return { data, problem };
}

export function TierPage({ who, tier, write }: { who: string; tier: number | undefined; write: (choice: RawChoice) => void }): JSX.Element {
  const { data, problem } = usePlan<{ plan: ShipTierPlan; name: string }>(`/api/ship-tier?who=${encodeURIComponent(who)}`, tier);
  const [sent, setSent] = useState<number | null>(null);
  return (
    <section className="level-up">
      <p><a href="/?as=gm&tab=ship">← до корабля</a></p>
      {sent !== null && tier !== undefined && tier >= sent && <p className="saved">Записано в лист корабля: тір {tier}. Відкотити — у «Що сталося».</p>}
      {problem !== null && <p className={sent === null ? 'refusal' : 'hint'}>{problem}</p>}
      {data !== null && (
        <TierForm key={data.plan.tier} plan={data.plan} name={data.name} confirm={(c) => { setSent(data.plan.tier); write(c); }} />
      )}
    </section>
  );
}

export function TierForm({ plan, name, confirm, initial }: { plan: ShipTierPlan; name: string; confirm: (c: ShipTierChoice) => void; initial?: Record<string, number> }): JSX.Element {
  const [abilities, setAbilities] = useState<Record<string, number>>(initial ?? {});
  const choice: ShipTierChoice = { kind: 'ship-tier', ...(plan.improvement ? { improvement: { abilities } } : {}) };
  const missing = shipTierMissing(plan, choice);
  const total = Object.values(abilities).reduce((s, v) => s + v, 0);
  return (
    <div className="level-form">
      <h2>{name}: тір {plan.tier - 1} → {plan.tier}</h2>
      <section>
        <h3>Що дає тір</h3>
        <ul>
          {plan.features.map((f) => <li key={f}>{f}</li>)}
          {plan.changes.map((c) => <li key={c.label}>{c.label}: {c.from} → {c.to}</li>)}
        </ul>
        <p className="hint">Числа — рушій корабля до й після; на диск лягає лише тір і вибір приросту.</p>
      </section>
      {plan.improvement && (
        <section>
          <h3>Приріст характеристик корабля: +2 разом</h3>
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
      <section className="level-confirm">
        {missing.length > 0 && <ul className="level-missing">{missing.map((m) => <li key={m}>Бракує: {m}</li>)}</ul>}
        <button type="button" disabled={missing.length > 0} onClick={() => confirm(choice)}>Підтвердити: {name} → тір {plan.tier}</button>
      </section>
    </div>
  );
}

export function RankPage({ who, name, write }: { who: string; name: string; write: (choice: RawChoice) => void }): JSX.Element {
  const [round, setRound] = useState(0);
  const { data, problem } = usePlan<{ plans: DeploymentRankPlan[] }>(`/api/deployment-rank?who=${encodeURIComponent(who)}`, round);
  const [sent, setSent] = useState<string | null>(null);
  return (
    <section className="level-up">
      <p><a href="/?as=gm&tab=ship">← до корабля</a></p>
      {sent !== null && <p className="saved">Надіслано: {sent}. Якщо щось не так — відповідь сервера вгорі; відкотити — у «Що сталося».</p>}
      {problem !== null && <p className="refusal">{problem}</p>}
      {data !== null && data.plans.length === 0 && <p className="hint">У листі посад {name} немає посади, яку можна підняти: або її немає, або вже 5 ранг.</p>}
      {data?.plans.map((plan) => (
        <RankForm
          key={`${plan.deployment}-${plan.rank}`}
          plan={plan}
          name={name}
          confirm={(c) => {
            setSent(`${plan.deployment} → ранг ${plan.rank}`);
            write(c);
            setTimeout(() => setRound((r) => r + 1), 600);
          }}
        />
      ))}
    </section>
  );
}

export function RankForm({ plan, name, confirm, initial }: { plan: DeploymentRankPlan; name: string; confirm: (c: DeploymentRankChoice) => void; initial?: Partial<DeploymentRankChoice> }): JSX.Element {
  const [techniques, setTechniques] = useState<string[]>(initial?.techniques ?? []);
  const [ventures, setVentures] = useState<string[]>(initial?.ventures ?? []);
  const choice: DeploymentRankChoice = { kind: 'deployment-rank', deployment: plan.deployment, techniques, ventures };
  const missing = deploymentRankMissing(plan, choice);
  const toggle = (list: string[], set: (l: string[]) => void, item: string, limit: number): void => {
    if (list.includes(item)) set(list.filter((x) => x !== item));
    else if (list.length < limit) set([...list, item]);
  };
  return (
    <div className="level-form">
      <h2>{name}: {plan.deployment}, ранг {plan.rank - 1} → {plan.rank}</h2>
      {plan.features.length > 0 && (
        <section>
          <h3>Що дає ранг</h3>
          <ul>{plan.features.map((f) => <li key={f}>{f}</li>)}</ul>
        </section>
      )}
      {plan.techniques.count > 0 && (
        <section>
          <h3>Нові прийоми: вибрано {techniques.length} з {plan.techniques.count}</h3>
          <div className="level-options">
            {plan.techniques.options.map((t) => (
              <label key={t}>
                <input type="checkbox" checked={techniques.includes(t)} onChange={() => toggle(techniques, setTechniques, t, plan.techniques.count)} />
                {t}
              </label>
            ))}
          </div>
        </section>
      )}
      {plan.ventures.count > 0 && (
        <section>
          <h3>Нові авантюри: вибрано {ventures.length} з {plan.ventures.count}</h3>
          <div className="level-options">
            {plan.ventures.options.map((v) => (
              <label key={v.name}>
                <input type="checkbox" checked={ventures.includes(v.name)} onChange={() => toggle(ventures, setVentures, v.name, plan.ventures.count)} />
                {v.name}{v.prerequisite === undefined ? '' : <small> · вимога: {v.prerequisite}</small>}
              </label>
            ))}
          </div>
          <p className="hint">Вимогу авантюри (рівень у класі, інша посада) перевіряє майстер — книга лишає це за ним.</p>
        </section>
      )}
      <section className="level-confirm">
        {missing.length > 0 && <ul className="level-missing">{missing.map((m) => <li key={m}>Бракує: {m}</li>)}</ul>}
        <button type="button" disabled={missing.length > 0} onClick={() => confirm(choice)}>Підтвердити: {name} → {plan.deployment} ранг {plan.rank}</button>
      </section>
    </div>
  );
}
