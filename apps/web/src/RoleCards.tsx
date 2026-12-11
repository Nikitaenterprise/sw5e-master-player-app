// The station card (F-032): what the person at a station can do. Since F-132 paper has
// its own station sheets (StationSheets.tsx); this card lives on the phone (F-061).
// Every line on it is the book's own text (the server reads it out of the archive), and
// where the book says nothing the card says that rather than showing an empty block.
import type { JSX } from 'react';
import { checkText, docUrl, type RoleCard, type RoleCardText, type ShipActionCard, type TermKind } from '@holotable/protocol';
import { Markdown } from './markdown.js';
import { bare, useTerm, type Term } from './terms.js';

/** A piece's name and its power die in the table's words (F-156). */
const said = (term: Term, kind: TermKind, p: RoleCardText): RoleCardText => ({
  ...p, name: term(kind, p.name), ...(p.powerDie === undefined ? {} : { powerDie: term('ship-system', p.powerDie) }),
});

const TEXT = {
  nobody: 'Ніхто не стоїть на цій станції. Нижче — те, що книга дає на першому ранзі.',
  noSheet: 'Листа посади немає, тому свого тут нічого: лише те, що книга дає станції.',
  helm: 'Дії Helm (керування) бере лише пілот. Решту дій бере будь-хто з екіпажу, кому це логічно за столом.',
  noCheck: 'Де перевірки не названо, книга її й не дає: Fire — це звичайна атака, решту вирішує майстер.',
  rankOf: (rank: number): string => `ранг ${rank}`,
  book: 'Станції й дії — з книги Starships of the Galaxy; назви — через глосарій, як решта термінів.',
} as const;

function Piece({ piece }: { piece: RoleCardText }): JSX.Element {
  return (
    <div className="role-piece">
      <h4>{piece.name}</h4>
      {piece.powerDie !== undefined && (
        <p className="role-meta">Кубик живлення: {piece.powerDie}</p>
      )}
      {piece.prerequisite !== undefined && (
        <p className="role-meta">Вимога: {piece.prerequisite}</p>
      )}
      <Markdown text={piece.text} />
    </div>
  );
}

/** The actions, short: names and the checks the book states, with Helm marked. */
export function ActionList({ actions }: { actions: ShipActionCard[] }): JSX.Element {
  const term = useTerm();
  const check = (c: string): string => checkText(c, bare(term));
  return (
    <ul className="role-actions">
      {actions.map((a) => (
        <li key={a.name}>
          <b>{term('ship-action', a.name)}</b>
          {a.pilotOnly && <span className="role-only"> лише пілот</span>}
          {a.checks.length > 0 && <span className="role-meta"> · {a.checks.map(check).join(' або ')}</span>}
          {a.parts.length > 0 && (
            <div className="role-parts">
              {a.parts.map((part) => (
                <span key={part.name}>
                  {term('ship-action', part.name)}
                  {part.checks.length > 0 && ` (${part.checks.map(check).join(' або ')})`}
                </span>
              ))}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

export function StationCard({ card, actions }: { card: RoleCard; actions: ShipActionCard[] }): JSX.Element {
  const term = useTerm();
  return (
    <article className="role-card">
      <header>
        <h2>
          {term('deployment', card.deployment)}
          {card.name !== undefined && <span className="role-who"> — {card.name}</span>}
        </h2>
        {card.role !== '' && <p className="role-role">{card.role}</p>}
        <p className="role-meta">
          {card.rank === null ? TEXT.nobody : TEXT.rankOf(card.rank)}
          {card.specialty && ' · спеціальність'}
        </p>
      </header>

      {card.problems.length > 0 && (
        <section className="role-warnings">
          <ul>{card.problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </section>
      )}

      {card.rankFeatures.length > 0 && (
        <section>
          <h3>Здібності станції</h3>
          {card.rankFeatures.map((f) => <Piece key={f.name} piece={said(term, 'feature', f)} />)}
        </section>
      )}

      {card.character !== null && card.techniques.length === 0 && card.ventures.length === 0 && (
        <p className="role-meta">{TEXT.noSheet}</p>
      )}

      {card.techniques.length > 0 && (
        <section>
          <h3>{term('feature', card.word)} — узяте</h3>
          {card.techniques.map((t) => <Piece key={t.name} piece={said(term, 'technique', t)} />)}
        </section>
      )}

      {card.ventures.length > 0 && (
        <section>
          <h3>Авантюри</h3>
          {card.ventures.map((v) => <Piece key={v.name} piece={said(term, 'venture', v)} />)}
        </section>
      )}

      <section>
        <h3>Дії в бою</h3>
        <p className="role-meta">{TEXT.helm}</p>
        <ActionList actions={actions} />
        <p className="role-meta">{TEXT.noCheck}</p>
      </section>

      <footer className="role-foot">
        {TEXT.book}{' '}
        <a href={docUrl('starship-deployment', card.deployment.toLowerCase())}>станція в довіднику</a>
        {' · '}
        <a href={docUrl('starship-rule', 'combat', 'actions-in-combat')}>дії в бою</a>
      </footer>
    </article>
  );
}

/**
 * The phone (F-061): the card of the station this player mans, folded away until they
 * need it. With no station there is one line instead — the GM has not seated them, and
 * guessing a station for them would be worse than saying so.
 */
export function MyStation({ card, actions, fighting = false }: { card: RoleCard | null; actions: ShipActionCard[]; fighting?: boolean }): JSX.Element {
  const term = useTerm();
  if (card === null) {
    return <p className="ship-line role-none">Станції поки немає: майстер садить за них на кораблі.</p>;
  }
  // In a space fight the station is what the player acts from, so it opens by itself (F-112).
  return (
    <details className="role-mine" open={fighting}>
      <summary>
        {fighting && <span className="role-fight">Йде космічний бій · </span>}
        Твоя станція: <b>{term('deployment', card.deployment)}</b>
        {card.rank !== null && <small> · ранг {card.rank}</small>}
      </summary>
      <StationCard card={card} actions={actions} />
    </details>
  );
}
