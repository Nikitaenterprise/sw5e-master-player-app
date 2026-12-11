// The crew on paper (F-132): one A4 sheet per manned station, in the shape of the
// character sheets, and one sheet with the ship's stations drawn as a plan — who sits
// where. They replace the screen-style station cards for printing (F-032, F-062); the
// phone keeps its own folded card (F-061).
//
// Every line of rules is the book's own text, read by the server out of the archive.
// The numbers are worked out the way the ship's sheet works them out: a ship's roll is
// the ship's part plus the bonus of whoever rolls it (SotG, docs/ЗВІРКА-КОРАБЛЯ.md).
import type { JSX } from 'react';
import {
  checkText, type RoleCard, type RoleCardText, type SheetSummary, type ShipActionCard, type ShipSummary, showTerm,
  type TermKind, type TermMode,
} from '@holotable/protocol';
import { Markdown } from './markdown.js';
import { Panel, Pill, Sheet, SheetHeader, SkillRow, signed } from './paper.js';
import { stationAction } from './Ship.js';
import { bare } from './terms.js';

const ABILITIES = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];

/** The six stations, in the order a plan of the ship reads: the nose first. */
export const SEATS: { deployment: string; area: string }[] = [
  { deployment: 'Pilot', area: 'pilot' },
  { deployment: 'Operator', area: 'operator' },
  { deployment: 'Coordinator', area: 'coordinator' },
  { deployment: 'Gunner', area: 'gunner' },
  { deployment: 'Mechanic', area: 'mechanic' },
  { deployment: 'Technician', area: 'technician' },
];

export const STATION_TEXT = {
  helm: 'Дії Helm (керування) бере лише пілот. Решту дій бере будь-хто з екіпажу, кому це логічно за столом.',
  noCheck: 'Де перевірки не названо, книга її й не дає: Fire — це звичайна атака, решту вирішує майстер.',
  noSheet: 'Листа посади немає, тому свого тут нічого: лише те, що книга дає станції.',
  nobody: 'Ніхто не стоїть на цій станції. Нижче — те, що книга дає на першому ранзі.',
  book: 'Станції й дії — з книги Starships of the Galaxy; коротко українською — з state/i18n/uk/summaries.json, повний текст — у довіднику.',
} as const;

/** Rank, and "specialty" when this station is the character's own. */
const rankLine = (card: RoleCard): string =>
  card.rank === null ? '—' : `${card.rank}${card.specialty ? ' · спеціальність' : ''}`;

/** The archive keeps the typesetter's page marks (`\pagebreakNum`) in some texts; paper drops them. */
export const bookText = (text: string): string => text.replace(/\\pagebreak\w*/g, '').trimEnd();

function Piece({ piece }: { piece: RoleCardText }): JSX.Element {
  return (
    <div className="station-piece">
      <h3>{piece.name}</h3>
      {piece.powerDie !== undefined && <p className="paper-legend">Кубик живлення: {piece.powerDie}</p>}
      {piece.prerequisite !== undefined && <p className="paper-legend">Вимога: {piece.prerequisite}</p>}
      {piece.summary !== undefined
        ? <p className="station-summary">{piece.summary}</p>
        : <Markdown text={bookText(piece.text)} />}
    </div>
  );
}

/**
 * One station on A4: who sits there and at what rank, the station's own action in full,
 * the ship's saves and guns as this person rolls them, what the rank gives, what was
 * taken there, and every other action of a space fight, short.
 */
export function StationSheet({
  card,
  actions,
  ship,
  sheet,
  glossary,
  mode,
  session,
  printedAt,
}: {
  card: RoleCard;
  actions: ShipActionCard[];
  ship: ShipSummary | undefined;
  /** The computed sheet of whoever sits here: their proficiency bonus is half of every roll. */
  sheet: SheetSummary | undefined;
  glossary: Record<string, string>;
  mode: TermMode;
  session: number;
  printedAt: Date;
}): JSX.Element {
  const narrow = (english: string): string => showTerm(glossary, mode === 'en' ? 'en' : 'uk', 'ability', english);
  // The station's own words through the glossary (F-091), like every other term.
  const term = (kind: TermKind, english: string): string => showTerm(glossary, mode, kind, english);
  const word = bare(term);
  const check = (c: string): string => checkText(c, word);
  const piece = (p: RoleCardText, kind: TermKind): RoleCardText => ({
    ...p, name: term(kind, p.name), ...(p.powerDie === undefined ? {} : { powerDie: term('ship-system', p.powerDie) }),
  });
  const main = stationAction(card.deployment);
  const mainCard = actions.find((a) => a.name === main);
  const others = actions.filter((a) => a.name !== main);
  const bonus = card.character === null ? null : sheet?.proficiencyBonus ?? null;
  const total = (part: number): string => (bonus === null ? `${signed(part)} + ?` : signed(part + bonus));

  return (
    <Sheet>
      <SheetHeader
        name={term('deployment', card.deployment)}
        caption="Станція корабля"
        fields={[
          { label: 'Хто сидить', value: card.name ?? 'вільна' },
          { label: 'Ранг', value: rankLine(card) },
          { label: 'Корабель', value: ship?.name ?? '—' },
          { label: 'Головна дія', value: main === undefined ? '—' : term('ship-action', main) },
        ]}
      />
      {card.role !== '' && <p className="sheet-prose" lang="en">{card.role}</p>}
      {card.rank === null && <p className="paper-legend">{STATION_TEXT.nobody}</p>}
      {card.problems.map((p) => <p key={p} className="paper-legend">{p}</p>)}

      {ship !== undefined && (
        <section className="station-numbers">
          <div className="station-pills">
            <Pill value={bonus === null ? '?' : signed(bonus)} label="Твій бонус майстерності" />
            <Pill value={total(ship.weaponAbilityModifier)} label="Влучання гарматами" />
          </div>
          <div>
            <h2>Сейви корабля, коли кидаєш ти</h2>
            <div className="station-saves">
              {ABILITIES.map((key) => (
                <SkillRow
                  key={key}
                  mark={ship.savingThrows[key]?.proficient === true ? 'proficient' : 'none'}
                  modifier={(ship.savingThrows[key]?.modifier ?? 0) + (bonus ?? 0)}
                  name={narrow(key)}
                />
              ))}
            </div>
            <p className="paper-legend">
              {bonus === null
                ? 'Станція вільна: до частки корабля додасться бонус майстерності того, хто сяде.'
                : `= частка корабля + твій бонус майстерності ${signed(bonus)}. Влучання = Мудрість корабля ${signed(ship.weaponAbilityModifier)} + твій бонус.`}
            </p>
          </div>
        </section>
      )}

      {mainCard !== undefined && (
        <section className="station-main">
          <h2>Головна дія — {term('ship-action', mainCard.name)}{mainCard.pilotOnly ? ' · лише пілот' : ''}</h2>
          {mainCard.checks.length > 0 && <p className="paper-legend">Перевірка: {mainCard.checks.map(check).join(' або ')}</p>}
          {mainCard.summary !== undefined
            ? <p className="station-summary">{mainCard.summary}</p>
            : <Markdown text={bookText(mainCard.text)} />}
        </section>
      )}

      <div className="station-texts">
        {card.rankFeatures.length > 0 && (
          <>
            <h2>Здібності станції{card.rank === null ? '' : ` · ранг ${card.rank}`}</h2>
            {card.rankFeatures.map((f) => <Piece key={f.name} piece={piece(f, 'feature')} />)}
          </>
        )}
        {card.character !== null && card.techniques.length === 0 && card.ventures.length === 0 && (
          <p className="paper-legend">{STATION_TEXT.noSheet}</p>
        )}
        {card.techniques.length > 0 && (
          <>
            <h2>{term('feature', card.word)} — узяте</h2>
            {card.techniques.map((t) => <Piece key={t.name} piece={piece(t, 'technique')} />)}
          </>
        )}
        {card.ventures.length > 0 && (
          <>
            <h2>Авантюри</h2>
            {card.ventures.map((v) => <Piece key={v.name} piece={piece(v, 'venture')} />)}
          </>
        )}
      </div>

      <section>
        <h2>Інші дії в бою</h2>
        <div className="station-actions">
          {others.map((a) => (
            <p key={a.name}>
              <b>{term('ship-action', a.name)}</b>
              {a.pilotOnly && <span className="paper-note"> · лише пілот</span>}
              {/* The Ukrainian line already names the check; the book's words would say it twice. */}
              {a.summary === undefined && a.checks.length > 0 && <span className="paper-note"> · {a.checks.map(check).join(' або ')}</span>}
              {a.summary !== undefined && <span className="station-action-summary"> — {a.summary}</span>}
              {a.parts.length > 0 && (
                <span className="paper-note">
                  {' '}· {a.parts.map((part) => `${term('ship-action', part.name)}${part.checks.length > 0 ? ` (${part.checks.map(check).join(' або ')})` : ''}`).join(', ')}
                </span>
              )}
            </p>
          ))}
        </div>
        <p className="paper-legend">{STATION_TEXT.helm} {STATION_TEXT.noCheck}</p>
      </section>

      <footer className="sheet-foot">
        <span>{term('deployment', card.deployment)}{card.name === undefined ? '' : ` · ${card.name}`} · Станція</span>
        <span>сесія {String(session).padStart(2, '0')} · {printedAt.toLocaleDateString('uk-UA')}</span>
      </footer>
    </Sheet>
  );
}

/**
 * Who sits where (F-132): the six stations laid out as a plan of the ship, the nose at
 * the top, each with the person at it, their rank and the station's own action. A free
 * station is drawn too, and says so — the table sees at once which seat nobody took.
 */
export function SeatingChart({
  cards,
  ship,
  glossary = {},
  mode = 'both',
  session,
  printedAt,
}: {
  cards: RoleCard[];
  ship: ShipSummary | undefined;
  /** The owner's words for the stations (F-091). */
  glossary?: Record<string, string>;
  mode?: TermMode;
  session: number;
  printedAt: Date;
}): JSX.Element {
  const term = (kind: TermKind, english: string): string => showTerm(glossary, mode, kind, english);
  const manned = cards.filter((c) => c.character !== null).length;
  const name = ship?.name ?? 'Корабель';
  return (
    <Sheet>
      <SheetHeader
        name={name}
        caption="Хто де сидить"
        fields={[
          { label: 'Модель', value: ship?.model ?? '—' },
          { label: 'Зайнято станцій', value: `${manned} з ${cards.length}` },
          { label: 'Мінімальний екіпаж', value: ship?.minimumCrew ?? '—' },
        ]}
      />
      <div className="seating">
        <svg className="seating-hull" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d="M50 1 L80 22 L97 70 L90 99 H10 L3 70 L20 22 Z" />
        </svg>
        {SEATS.map(({ deployment, area }) => {
          const card = cards.find((c) => c.deployment === deployment);
          const free = card === undefined || card.character === null;
          return (
            <div key={deployment} className={`seating-seat${free ? ' free' : ''}`} style={{ gridArea: area }}>
              <Panel label={term('deployment', deployment)} plain>
                <b>{free ? 'вільна' : card?.name}</b>
                {!free && card !== undefined && <div className="paper-legend">ранг {rankLine(card)}</div>}
                <div className="paper-legend">головна дія: {stationAction(deployment) === undefined ? '—' : term('ship-action', stationAction(deployment) as string)}</div>
              </Panel>
            </div>
          );
        })}
      </div>
      <p className="paper-legend">{STATION_TEXT.helm}</p>
      <p className="paper-legend">
        Пересаджує майстер — блок «Станції» в панелі корабля; аркуші друкуються з тими, хто сидить зараз.
      </p>
      <footer className="sheet-foot">
        <span>{name} · Хто де сидить</span>
        <span>сесія {String(session).padStart(2, '0')} · {printedAt.toLocaleDateString('uk-UA')}</span>
      </footer>
    </Sheet>
  );
}
