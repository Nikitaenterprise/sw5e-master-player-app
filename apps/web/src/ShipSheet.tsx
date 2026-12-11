// The ship's sheet (F-031): every number of «Мандрівна Зоря» in one place. /?as=ship
//
// Until now the ship lived in a PowerPoint slide and, since F-060, in the GM's panel —
// which shows what is happening (hull, shields, power) but not what the ship IS. This
// page is the other half: the sheet, the way F-030 is the sheet for a character.
//
// Same rules as the paper sheets: one HTTP request, the engine's numbers (ADR 0003),
// no socket and no place at the table. The markup is print-ready; the six station cards
// (F-032) are printed from this page too, after the sheet, and F-062 adds the button on
// the GM's screen that opens it.
import { useEffect, useState, type JSX, type ReactNode } from 'react';
import {
  DEPLOYMENTS,
  SHIP_SYSTEM_NAMES,
  showTerm,
  shipMaxima,
  type CharacterState,
  type DeploymentSummary,
  type PrintData,
  type ShipState,
  type ShipSummary,
  type SheetSummary,
  type RoleCard,
  type TermKind,
  type TermMode,
} from '@holotable/protocol';
import { name } from './characters.js';
import { SIZE, both } from './Print.js';
import {
  Ability, ArmorClass, Group, Panel, Pill, Sheet, SheetHeader, SkillRow, Ticks, Vital, WeaponTable, signed,
} from './paper.js';
import { readMode } from './terms.js';
import { SeatingChart, StationSheet } from './StationSheets.js';

const ABILITIES = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];

/** A fact of the sheet: what it is called on the left, the number on the right. */
function Fact({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return (
    <div className="paper-skill">
      <span className="paper-what">{label}</span>
      <b>{children}</b>
    </div>
  );
}

/**
 * The sheet of one ship, on A4 in the shape of the character sheets (F-131): the same
 * paper kit, three columns, what is computed printed and what changes in play left blank
 * for a pencil. Everything comes from the engine's summary and the state the server sent
 * with it; the only arithmetic here is "what is left", which the GM's panel does the
 * same way.
 */
export function ShipSheet({
  summary,
  state,
  deployments,
  sheets = {},
  party,
  glossary,
  mode,
  session,
  printedAt,
  problems = [],
}: {
  summary: ShipSummary;
  state: ShipState;
  /** The party's computed sheets: a station's roll adds the bonus of whoever mans it. */
  sheets?: Record<string, SheetSummary>;
  /** Deployment sheets by character slug: who is at which station, and what they took. */
  deployments: Record<string, DeploymentSummary[]>;
  party: Record<string, CharacterState>;
  glossary: Record<string, string>;
  mode: TermMode;
  session: number;
  printedAt: Date;
  /** What is wrong with the owner's files, in the checker's own words. */
  problems?: string[];
}): JSX.Element {
  const term = (kind: TermKind, english: string): string => showTerm(glossary, mode, kind, english);
  const narrow = (kind: TermKind, english: string): string =>
    showTerm(glossary, mode === 'en' ? 'en' : 'uk', kind, english);
  const max = shipMaxima(summary, state);
  const left = {
    hull: Math.max(0, max.hull - (state.hullPointsLost ?? 0)),
    shields: Math.max(0, max.shields - (state.shieldPointsLost ?? 0)),
    fuel: (summary.fuelCapacity ?? 0) - (state.fuelUsed ?? 0),
  };
  // The attack number of a ship weapon is the ship's Wisdom plus the proficiency bonus
  // of the gunner at the station (SotG; docs/ЗВІРКА-КОРАБЛЯ.md says the paper sheet got
  // this wrong by writing the ship's half alone). With the station free there is no full
  // number to write, and the sheet says so instead of printing half of one.
  const gunnerSeat = summary.crew.find((c) => c.deployment === 'Gunner');
  const gunnerBonus = gunnerSeat === undefined ? null : sheets[gunnerSeat.character]?.proficiencyBonus ?? null;
  const gun = {
    who: gunnerSeat === undefined ? null : sheets[gunnerSeat.character]?.name ?? gunnerSeat.character,
    bonus: gunnerBonus,
    total: gunnerBonus === null ? null : summary.weaponAbilityModifier + gunnerBonus,
  };
  // System damage of 4 or more halves the maxima (the book's table). The sheet shows
  // what the ship IS, so a halved number must say why it is halved.
  const halved = max.hull < summary.hull.max;
  const damage = state.systemDamage ?? 0;
  const conditions = state.conditions ?? [];
  const usedPower = state.powerDiceUsed ?? {};
  const saves = state.destructionSaves ?? { successes: 0, failures: 0 };
  const anyProficient = ABILITIES.some((a) => summary.savingThrows[a]?.proficient === true);

  return (
    <Sheet>
      <SheetHeader
        name={summary.name}
        caption="Назва корабля"
        fields={[
          { label: 'Модель', value: summary.model ?? '—' },
          { label: 'Розмір і тір', value: `${term('starship-size', summary.size) !== summary.size ? term('starship-size', summary.size) : both(mode, SIZE[summary.size], summary.size)} · тір ${summary.tier}` },
          { label: 'Роль', value: summary.role === '' ? '—' : term('ship-role', summary.role) },
          { label: 'Мінімальний екіпаж', value: summary.minimumCrew === null ? '—' : summary.minimumCrew },
        ]}
      />

      <div className="sheet-columns">
        <section className="sheet-col-abilities">
          <Group label="Характеристики й сейви">
            {ABILITIES.map((key) => (
              <Ability
                key={key}
                name={narrow('ability', key)}
                modifier={summary.abilities[key]?.modifier ?? 0}
                score={summary.abilities[key]?.score ?? '—'}
              >
                <SkillRow
                  mark={summary.savingThrows[key]?.proficient === true ? 'proficient' : 'none'}
                  modifier={summary.savingThrows[key]?.modifier ?? 0}
                  name="Рятівний кидок"
                />
              </Ability>
            ))}
            <p className="paper-legend">
              Сейв тут — <b>частка корабля</b>. Сейв кидає той, хто за станцією, і додає до цього числа свій
              бонус майстерності — за книгою корабельний сейв складається з обох.
              {anyProficient ? ' ● — володіння сейвом, як вписано в лист корабля.' : ' Володінь сейвами в листі корабля не вписано.'}
            </p>
          </Group>
        </section>

        <section className="sheet-col-main">
          <div className="sheet-row">
            <Pill value={summary.speed === null ? '—' : summary.speed} label="Швидкість, фт" />
            <Pill value={summary.turning === null ? '—' : summary.turning} label="Поворотність, фт" />
          </div>
          <ArmorClass value={summary.armorClass}>
            <div className="paper-legend">зменшення шкоди {summary.damageReduction} — від броні, при влучанні атакою</div>
          </ArmorClass>

          <h2>Зброя</h2>
          {summary.weapons.length === 0 ? (
            <p className="paper-legend">Зброї в листі немає.</p>
          ) : (
            <WeaponTable
              rows={summary.weapons.map((w) => ({
                name: term('starship-weapon', w.name),
                toHit: gun.total === null ? `${signed(summary.weaponAbilityModifier)} + ?` : signed(gun.total),
                damage: `${w.damage} ${narrow('damage', w.damageType)}`,
                range: w.range === null ? '—' : `${w.range.normal}/${w.range.long}`,
                under: [w.turret ? 'турельна' : 'нерухома', w.mounting, ...w.properties].join(' · '),
              }))}
            />
          )}
          <p className="paper-legend">
            {gun.total === null ? (
              <>
                Влучання: Мудрість корабля {signed(summary.weaponAbilityModifier)} <b>плюс бонус майстерності
                того, хто стане до гармати</b>. Поки станція Gunner вільна, повного числа немає — тому тут «+ ?».
              </>
            ) : (
              <>
                Влучання {signed(gun.total)} = Мудрість корабля {signed(summary.weaponAbilityModifier)} + бонус
                майстерності навідника ({gun.who} {signed(gun.bonus as number)}). Стане інший — число інше.
              </>
            )}
            {' '}Вид у таблиці — дистанція в футах, звичайна/далека.
          </p>

          <h2>Екіпаж і станції</h2>
          {summary.crew.length === 0 ? (
            <p className="paper-legend">У листі корабля екіпаж не розставлений.</p>
          ) : (
            <div className="sheet-crew">
              {summary.crew.map((c) => {
                const sheetsOf = deployments[c.character] ?? [];
                const own = sheetsOf.find((d) => d.deployment === c.deployment);
                // A sheet about another station is not this station's sheet: taking the
                // first one at hand would print someone else's rank under this station.
                const elsewhere = own === undefined ? sheetsOf.map((d) => d.deployment) : [];
                const tired = typeof party[c.character]?.exhaustion === 'number' ? (party[c.character]?.exhaustion as number) : 0;
                return (
                  <div key={c.character} className="sheet-crew-row">
                    <p>
                      <b>{name(c.character)} — {term('deployment', c.deployment)}</b>
                      {own === undefined ? (
                        elsewhere.length === 0
                          ? <span className="paper-note"> · листа посади немає</span>
                          : <span className="paper-note"> · листа посади на цю станцію немає (у листі: {elsewhere.map((d) => term('deployment', d)).join(', ')})</span>
                      ) : (
                        <span className="paper-note"> · ранг {own.rank}{own.specialty ? ' · спеціальність' : ''}</span>
                      )}
                      {tired > 0 && <span className="paper-note"> · виснаження {tired}</span>}
                    </p>
                    {own !== undefined && own.techniques.length > 0 && (
                      <p className="paper-legend">Прийоми: {own.techniques.map((t) => term('technique', t)).join(' · ')}</p>
                    )}
                    {own !== undefined && own.ventures.length > 0 && (
                      <p className="paper-legend">Авантюри: {own.ventures.map((v) => term('venture', v)).join(' · ')}</p>
                    )}
                  </div>
                );
              })}
              {(() => {
                const ranks = [...new Set(summary.crew.flatMap((c) =>
                  (deployments[c.character] ?? []).filter((d) => d.deployment === c.deployment)
                    .map((d) => `${d.rank}:${d.allowed.techniques}:${d.allowed.ventures}`)))];
                return ranks.map((r) => {
                  const [rank, techniques, ventures] = r.split(':');
                  return (
                    <p key={r} className="paper-legend">
                      На ранзі {rank} книга дає прийомів {techniques}, авантюр {ventures}.
                    </p>
                  );
                });
              })()}
            </div>
          )}
        </section>

        <section className="sheet-col-vitals">
          <Vital label="Максимум корпусу" value={max.hull} write={false}>
            <div className="paper-legend">
              {summary.hull.dice.count}{summary.hull.dice.size} · на момент друку: {left.hull}/{max.hull}
              {halved ? ` · повний корпус ${summary.hull.max}` : ''}
            </div>
          </Vital>
          <Vital label="Поточний корпус" />
          {summary.shields === null ? (
            <Panel label="Щити" plain><span className="paper-legend">немає</span></Panel>
          ) : (
            <>
              <Vital label="Максимум щитів" value={max.shields} write={false}>
                <div className="paper-legend">
                  регенерація {max.regeneration} за хід · на момент друку: {left.shields}/{max.shields}
                </div>
              </Vital>
              <Vital label="Поточні щити" />
            </>
          )}
          {halved && (
            <p className="paper-legend">
              Пошкодження систем {damage}: максимуми корпусу, щитів і регенерації тут <b>різані навпіл</b>, як
              велить книга. Паспортні числа корабля — удвічі більші.
            </p>
          )}
          <Panel label="Кубики корпусу" plain>
            <div className="paper-skill">
              <span className="paper-what">{summary.hull.dice.count} × {summary.hull.dice.size}</span>
              <Ticks total={summary.hull.dice.count} />
            </div>
          </Panel>
          <Panel label="Живлення" plain>
            <div className="paper-skill">
              <span className="paper-what">центральний запас</span>
              <Ticks total={summary.power.central} used={usedPower.central ?? 0} />
            </div>
            {SHIP_SYSTEM_NAMES.map((system) => (
              <div key={system} className="paper-skill">
                <span className="paper-what">{SYSTEM[system]}</span>
                <Ticks total={summary.power.perSystem} used={usedPower.systems?.[system] ?? 0} />
              </div>
            ))}
            <div className="paper-legend">кубик {summary.power.die} · відновлення {summary.power.recovery} за хід</div>
          </Panel>
          <Panel label="Пошкодження систем" plain>
            <div className="paper-skill">
              <span className="paper-what">рівень</span>
              <Ticks total={6} used={damage} />
            </div>
            {conditions.length > 0 && <div className="paper-legend">{conditions.join(', ')}</div>}
          </Panel>
          <Panel label="Рятівні від руйнування" plain>
            <div className="paper-skill"><span className="paper-what">успіх</span><Ticks total={3} used={saves.successes} /></div>
            <div className="paper-skill"><span className="paper-what">провал</span><Ticks total={3} used={saves.failures} /></div>
          </Panel>
        </section>
      </div>

      <section className="sheet-bottom">
        <div>
          <h2>Місткість</h2>
          <div className="sheet-hold">
            <Fact label="Трюм">{summary.cargoTons === null ? '—' : `${summary.cargoTons} т`}</Fact>
            <Fact label="Паливо">
              {summary.fuelCapacity === null ? '—' : `${summary.fuelCapacity} · на момент друку ${left.fuel}/${summary.fuelCapacity}`}
            </Fact>
            <Fact label="Сюїти">
              {summary.suites.used} з {summary.suites.max}
              {summary.suites.capacity === null ? '' : ` · селять ${summary.suites.capacity}`}
            </Fact>
            <Fact label="Слоти модифікацій">
              зайнято {summary.modificationSlots.used}, вільно {Math.max(0, summary.modificationSlots.max - summary.modificationSlots.used)} з {summary.modificationSlots.max}
            </Fact>
          </div>
          {(summary.warnings.length > 0 || problems.length > 0) && (
            <>
              <h2>Застереження рушія</h2>
              {[...summary.warnings, ...problems].map((w) => <p key={w} className="paper-legend">{w}</p>)}
            </>
          )}
        </div>
        <Panel label="Нотатки">
          <div className="paper-lines" style={{ height: '27.6mm' }} />
        </Panel>
      </section>

      <footer className="sheet-foot">
        <span>{summary.name} · Лист корабля</span>
        <span>сесія {String(session).padStart(2, '0')} · {printedAt.toLocaleDateString('uk-UA')}</span>
      </footer>
    </Sheet>
  );
}

/** The five systems power dice are stored in, by the book's names (SotG). */
const SYSTEM: Record<string, string> = {
  communications: 'звʼязок', engines: 'двигуни', shields: 'щити', sensors: 'сенсори', weapons: 'зброя',
};

/**
 * What the page hands to each sheet, taken out of one server answer. A pure function on
 * purpose: the wiring from `/sheets.json` to the sheet is the half a render test cannot
 * see, and the independent review of F-031 found exactly that half untested — a page
 * that passed no deployments and no problems went green. Now it cannot.
 */
export interface ShipSheetProps {
  slug: string;
  summary: ShipSummary;
  state: ShipState;
  sheets: Record<string, SheetSummary>;
  deployments: Record<string, DeploymentSummary[]>;
  party: Record<string, CharacterState>;
  glossary: Record<string, string>;
  session: number;
  problems: string[];
}

export function shipSheetsFrom(data: PrintData, only: string | null = null): ShipSheetProps[] {
  const ships = data.ships ?? {};
  return Object.keys(ships)
    .filter((slug) => only === null || slug === only)
    .map((slug) => ({
      slug,
      summary: (ships[slug] as { summary: ShipSummary }).summary,
      state: (ships[slug] as { state: ShipState }).state,
      sheets: data.sheets,
      deployments: data.deployments ?? {},
      party: data.characters,
      glossary: data.glossary,
      session: data.session,
      problems: data.shipProblems ?? [],
    }));
}

/**
 * The GM's buttons for the printer (F-062). Opening a page rather than printing from
 * here on purpose: the GM sees on paper's own page what is about to come out, and the
 * browser's print dialog is one click away. Each link is an address `printPlan` knows.
 */
export function ShipPrintLinks({ stations = [...DEPLOYMENTS] }: { stations?: string[] } = {}): JSX.Element {
  return (
    <div className="buttons">
      <a className="button-like" href="/?as=ship" target="_blank" rel="noreferrer">
        Роздрукувати корабель
        <small>лист корабля, схема «хто де сидить» і аркуш кожної зайнятої станції</small>
      </a>
      <a className="button-like" href="/?as=ship&what=sheet" target="_blank" rel="noreferrer">
        Лише лист корабля
        <small>один аркуш A4 із числами рушія</small>
      </a>
      <a className="button-like" href="/?as=ship&what=cards" target="_blank" rel="noreferrer">
        Лише розсадка
        <small>схема «хто де сидить» і аркуші станцій — роздати тим, хто сів</small>
      </a>
      {stations.length > 0 && (
        <p className="hint">
          Один аркуш станції:{' '}
          {stations.map((station, i) => (
            <span key={station}>
              {i > 0 && ' · '}
              <a href={`/?as=ship&card=${encodeURIComponent(station)}`} target="_blank" rel="noreferrer">{station}</a>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

/**
 * What to print, worked out from the address (F-062). The GM's screen has a button for
 * each case, so the page itself never has to guess:
 *   `?as=ship`                  — the ship's sheet, who-sits-where and every manned station,
 *   `?as=ship&what=sheet`       — the sheet alone,
 *   `?as=ship&what=cards`       — who-sits-where and the manned stations (F-132),
 *   `?as=ship&card=Pilot`       — one station, for the player who took it — free or not,
 *   `?ship=<slug>`              — one ship, when the party has more than one.
 * A station nobody has heard of is said out loud rather than printing nothing: an empty
 * page in the print dialog looks like a broken app, and it is not.
 */
export interface PrintPlan {
  sheets: ShipSheetProps[];
  /** The stations that get a sheet each: the manned ones, or the one asked for. */
  cards: RoleCard[];
  /** Whether the who-sits-where plan goes on paper (F-132). */
  seating: boolean;
  /** What the toolbar says is about to come out of the printer. */
  text: string;
  /** What is wrong with the address itself, in words. */
  problem: string | null;
}

export function printPlan(data: PrintData, search: string): PrintPlan {
  const params = new URLSearchParams(search);
  const only = params.get('ship');
  const what = params.get('what');
  const card = params.get('card');
  const everySheet = shipSheetsFrom(data, only);
  const everyCard = data.roles ?? [];

  if (card !== null) {
    const wanted = everyCard.filter((c) => c.deployment.toLowerCase() === card.trim().toLowerCase());
    if (wanted.length === 0) {
      return {
        sheets: [], cards: [], seating: false, text: '',
        problem: `станції «${card}» немає: є ${everyCard.map((c) => c.deployment).join(', ') || 'жодної'}`,
      };
    }
    const who = wanted[0]?.name;
    return {
      sheets: [], cards: wanted, seating: false,
      text: `Один аркуш A4: станція ${wanted[0]?.deployment}${who === undefined ? '' : ` (${who})`}.`,
      problem: null,
    };
  }
  // A free station gets no sheet of its own: the plan shows it as free (F-132).
  const manned = everyCard.filter((c) => c.character !== null);
  const seating = everyCard.length > 0;
  const crew = seating ? `схема «хто де сидить» і ${manned.length} ${stations(manned.length)}` : '';
  if (what === 'cards') {
    return {
      sheets: [], cards: manned, seating,
      text: seating ? `Розсадка: ${crew} — по одному на аркуш A4.` : 'Станцій немає.',
      problem: null,
    };
  }
  if (what === 'sheet') {
    return {
      sheets: everySheet, cards: [], seating: false,
      text: `${everySheet.length === 1 ? 'Один аркуш' : `${everySheet.length} аркушів`} A4: лист корабля з числами рушія.`,
      problem: null,
    };
  }
  return {
    sheets: everySheet, cards: manned, seating,
    text: `${everySheet.length === 1 ? 'Один аркуш' : `${everySheet.length} аркушів`} A4: лист корабля з числами рушія`
      + (seating ? `, далі ${crew} — по одному на аркуш.` : '.'),
    problem: null,
  };
}

/** The Ukrainian plural of "station sheet" for a count: one, a few, many. */
function stations(n: number): string {
  const last = n % 10;
  const teen = n % 100 >= 11 && n % 100 <= 14;
  if (last === 1 && !teen) return 'аркуш станції';
  if (last >= 2 && last <= 4 && !teen) return 'аркуші станцій';
  return 'аркушів станцій';
}

/** The page: every ship the owner's folder holds, newest state, ready for paper. */
export function ShipSheetPage(): JSX.Element {
  const [data, setData] = useState<PrintData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetch('/sheets.json')
      .then((r) => (r.ok ? (r.json() as Promise<PrintData>) : Promise.reject(new Error(`сервер відповів ${r.status}`))))
      .then(setData)
      .catch((e: unknown) => setError(String((e as Error).message ?? e)));
  }, []);

  if (error !== null) return <p className="print-message">Не вдалося взяти лист корабля в сервера: {error}</p>;
  if (data === null) return <p className="print-message">Беру лист корабля в сервера…</p>;
  const plan = printPlan(data, location.search);
  // The stations belong to the party's ship; the server builds them for the first one.
  const firstShip = plan.sheets[0]?.summary ?? Object.values(data.ships ?? {})[0]?.summary;
  if (plan.problem !== null) return <p className="print-message">{plan.problem}</p>;
  if (plan.sheets.length === 0 && plan.cards.length === 0) {
    return <p className="print-message">У `state/ships/` немає жодного листа корабля — покласти його туди може лише власник.</p>;
  }
  return (
    <div className="print-root">
      <div className="print-toolbar">
        <button type="button" onClick={() => window.print()}>Друкувати</button>
        <span>{plan.text} У вікні друку — «Зберегти як PDF».</span>
      </div>
      {plan.sheets.map((one) => (
        <ShipSheet
          key={one.slug}
          summary={one.summary}
          state={one.state}
          sheets={one.sheets}
          deployments={one.deployments}
          party={one.party}
          glossary={one.glossary}
          mode={readMode()}
          session={one.session}
          printedAt={new Date()}
          problems={one.problems}
        />
      ))}
      {plan.seating && (
        <SeatingChart cards={data.roles ?? []} ship={firstShip} glossary={data.glossary} mode={readMode()} session={data.session} printedAt={new Date()} />
      )}
      {plan.cards.map((card) => (
        <StationSheet
          key={card.deployment}
          card={card}
          actions={data.shipActions ?? []}
          ship={firstShip}
          sheet={card.character === null ? undefined : data.sheets[card.character]}
          glossary={data.glossary}
          mode={readMode()}
          session={data.session}
          printedAt={new Date()}
        />
      ))}
    </div>
  );
}
