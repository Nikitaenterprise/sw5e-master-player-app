// The character sheet on A4 (F-030). Open /?as=print (all five) or
// /?as=print&character=<slug>, then the browser's Print → Save as PDF.
//
// The numbers are the very ones on the GM card: one source, the engine, computed on
// the server and read here over plain HTTP. The page is a plain HTML document styled
// for paper — no PDF library, nothing native (ADR 0004).
//
// It is also the backup: if the laptop dies mid-session, the game goes on with these
// sheets, so each one carries the state at the moment of printing.
import { useEffect, useState, type JSX } from 'react';
import {
  creditsOf, showTerm, usedOf, type CharacterProfile, type CharacterState, type CompanionPrint, type PrintData,
  type PrintEntry, type SheetDescriptions,
  type SheetSummary, type TermKind, type TermMode,
} from '@holotable/protocol';
import { readMode } from './terms.js';
import {
  Ability, ArmorClass, FeatureRow, Group, Panel, Pill, Sheet, SheetHeader, SkillRow, Ticks,
  Vital, WeaponTable, rollLegend, signed, type Mark,
} from './paper.js';

const ABILITIES: { key: string; short: string }[] = [
  { key: 'Strength', short: 'СИЛ' },
  { key: 'Dexterity', short: 'СПР' },
  { key: 'Constitution', short: 'СТА' },
  { key: 'Intelligence', short: 'ІНТ' },
  { key: 'Wisdom', short: 'МУД' },
  { key: 'Charisma', short: 'ХАР' },
];

/** Which ability each skill uses, for the small label next to it. */
const SKILL_ABILITY: Record<string, string> = {
  Athletics: 'СИЛ', Acrobatics: 'СПР', 'Sleight of Hand': 'СПР', Stealth: 'СПР',
  Investigation: 'ІНТ', Lore: 'ІНТ', Nature: 'ІНТ', Piloting: 'ІНТ', Technology: 'ІНТ',
  'Animal Handling': 'МУД', Insight: 'МУД', Medicine: 'МУД', Perception: 'МУД', Survival: 'МУД',
  Deception: 'ХАР', Intimidation: 'ХАР', Performance: 'ХАР', Persuasion: 'ХАР',
};

const MOVE: Record<string, string> = {
  climbing: 'лазіння', swimming: 'плавання', flying: 'політ', burrowing: 'риття',
};

const num = (v: unknown): number => (typeof v === 'number' ? v : 0);
/** Feet as the books give them, with metres next to them for the table. */
export const feet = (n: number): string => `${n} фт (${Math.round(n * 0.3)} м)`;

/** A property as written on a weapon ("reload 8", "power cell (range 30/120)"): name translated, rest kept. */
export function propertyText(term: (kind: TermKind, en: string) => string, raw: string): string {
  const m = /^([a-z][a-z -]*?)(\s+[\d(].*)?$/i.exec(raw.trim());
  if (m?.[1] === undefined) return raw;
  return `${term('property', m[1])}${m[2] ?? ''}`;
}

/** "2nd" → "2": the books' ordinal, as a plain number for the sheet. */
export const levelNumber = (ordinal: string): string => /^(\d+)/.exec(ordinal)?.[1] ?? ordinal;

/** Whether the sheet prints in full (F-129). The device remembers the last choice. */
const FULL_KEY = 'holotable:print-full';

function readFull(search: string): boolean {
  const param = new URLSearchParams(search).get('full');
  if (param === '1' || param === 'yes') return true;
  if (param === '0' || param === 'no') return false;
  try {
    return localStorage.getItem(FULL_KEY) !== '0';
  } catch {
    // A browser with storage switched off still prints; it just forgets the choice.
    return true;
  }
}

/**
 * Which sheets an address asks for: `?character=<slug>` one character, `?companion=<slug>`
 * one companion (F-130), nothing — everyone, the companions after the party. A slug the
 * server does not know prints nothing rather than everything.
 */
export function printTargets(
  search: string,
  data: Pick<PrintData, 'sheets' | 'companions'>,
): { characters: string[]; companions: string[] } {
  const params = new URLSearchParams(search);
  const character = params.get('character');
  const companion = params.get('companion');
  const companions = data.companions ?? {};
  const byName = (names: Record<string, { name: string } | undefined>) => (a: string, b: string): number =>
    (names[a]?.name ?? a).localeCompare(names[b]?.name ?? b, 'uk');
  if (companion !== null) {
    return { characters: [], companions: companions[companion] === undefined ? [] : [companion] };
  }
  const characters = Object.keys(data.sheets)
    .filter((slug) => character === null || slug === character)
    .sort(byName(data.sheets));
  return { characters, companions: character === null ? Object.keys(companions).sort(byName(companions)) : [] };
}

export function PrintPage(): JSX.Element {
  const [data, setData] = useState<PrintData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [full, setFull] = useState<boolean>(() => readFull(location.search));

  useEffect(() => {
    fetch('/sheets.json')
      .then((r) => (r.ok ? (r.json() as Promise<PrintData>) : Promise.reject(new Error(`сервер відповів ${r.status}`))))
      .then(setData)
      .catch((e: unknown) => setError(String((e as Error).message ?? e)));
  }, []);

  if (error !== null) return <p className="print-message">Не вдалося взяти листи в сервера: {error}</p>;
  if (data === null) return <p className="print-message">Беру листи в сервера…</p>;

  const targets = printTargets(location.search, data);
  const slugs = targets.characters;
  const count = slugs.length + targets.companions.length;

  return (
    <div className="print-root">
      <div className="print-toolbar">
        <button type="button" onClick={() => window.print()}>Друкувати</button>
        <label className="print-full">
          <input
            type="checkbox"
            checked={full}
            onChange={(e) => {
              setFull(e.target.checked);
              try { localStorage.setItem(FULL_KEY, e.target.checked ? '1' : '0'); } catch { /* storage off */ }
            }}
          />
          Повністю: сили, маневри й здібності текстом
        </label>
        <span>
          {count === 1 ? 'Один лист' : `${count} листів`} A4. У вікні друку: «Зберегти як PDF» або принтер;
          поля — «Немає» або «Типові».{full ? '' : ' Зараз — лише бойова сторінка.'}
        </span>
      </div>
      {slugs.map((slug) => (
        <PrintSheet
          key={slug}
          sheet={data.sheets[slug] as SheetSummary}
          state={data.characters[slug] ?? {}}
          glossary={data.glossary}
          mode={readMode()}
          session={data.session}
          printedAt={new Date()}
          full={full}
          descriptions={data.descriptions?.[slug]}
          profile={data.profiles?.[slug]}
        />
      ))}
      {targets.companions.map((slug) => (
        <CompanionSheet
          key={slug}
          companion={data.companions?.[slug] as CompanionPrint}
          state={data.companionStates?.[slug] ?? {}}
          glossary={data.glossary}
          mode={readMode()}
          session={data.session}
          printedAt={new Date()}
        />
      ))}
    </div>
  );
}

/** The book's sizes and creature types, for the companion's header (F-130). */
export const SIZE: Record<string, string> = {
  Tiny: 'Крихітний', Small: 'Малий', Medium: 'Середній', Large: 'Великий', Huge: 'Величезний', Gargantuan: 'Гігантський',
};
const CREATURE: Record<string, string> = { Droid: 'Дроїд', Beast: 'Звір' };

/** Ukrainian, English or both, as the glossary shows a term — for words it does not hold. */
export const both = (mode: TermMode, uk: string | undefined, en: string): string =>
  uk === undefined || mode === 'en' ? en : mode === 'uk' ? uk : `${uk} (${en})`;

/**
 * A companion on A4 (F-130): Nigra's droid gets a sheet in the same shape as the people's,
 * from the same paper kit. The numbers are the companion engine's — the very ones of the
 * panel on Nigra's card — computed on the server, never stored (ADR 0003).
 *
 * What the owner's own sheet sets against the book (level 1 instead of the owner's level,
 * maximum HP 6 instead of 5) is printed as written and marked ✎, as a hand edit is on a
 * character. The engine's warnings stay on the GM's screen (F-142): paper is for the table.
 */
export function CompanionSheet({
  companion,
  state,
  glossary,
  mode,
  session,
  printedAt,
}: {
  companion: CompanionPrint;
  state: CharacterState;
  glossary: Record<string, string>;
  mode: TermMode;
  session: number;
  printedAt: Date;
}): JSX.Element {
  const term = (kind: TermKind, english: string): string => showTerm(glossary, mode, kind, english);
  const narrow = (kind: TermKind, english: string): string =>
    showTerm(glossary, mode === 'en' ? 'en' : 'uk', kind, english);
  const c = companion;
  const lost = num(state.hitPointsLost);
  const conditions = (Array.isArray(state.conditions) ? state.conditions : []) as string[];
  const order = Object.keys(SKILL_ABILITY);
  const skillsOf = (ability: string): CompanionPrint['skills'] =>
    c.skills.filter((k) => k.ability === ability).sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
  const dice = /^(\d+)(d\d+)$/.exec(c.hitDice);
  const mark = (yes: boolean): string => (yes ? '✎' : '');
  const anyFromSheet = c.fromSheet.level || c.fromSheet.maxHitPoints;
  const defences: [string, string[]][] = [
    ['Опір', c.resistances], ['Імунітет', c.immunities], ['Вразливість', c.vulnerabilities],
  ];

  return (
    <Sheet>
      <SheetHeader
        name={c.name}
        caption="Імʼя компаньйона"
        fields={[
          { label: 'Вид компаньйона', value: c.label },
          { label: 'Рівень', value: `${c.level}${mark(c.fromSheet.level)}` },
          { label: 'Господар', value: c.ownerName },
          { label: 'Розмір і тип', value: `${both(mode, SIZE[c.size], c.size)} · ${both(mode, CREATURE[c.creatureType], c.creatureType)}` },
        ]}
      />

      <div className="sheet-columns">
        <section className="sheet-col-abilities">
          <Group label="Характеристики, сейви й навички">
            {ABILITIES.map(({ key }) => (
              <Ability
                key={key}
                name={narrow('ability', key)}
                modifier={c.abilityModifiers[key] ?? 0}
                score={c.abilityScores[key] ?? 0}
              >
                <SkillRow mark="none" modifier={c.abilityModifiers[key] ?? 0} name="Рятівний кидок" />
                {skillsOf(key).map((k) => (
                  <SkillRow key={k.name} mark={k.proficient ? 'proficient' : 'none'} modifier={k.modifier} name={narrow('skill', k.name)} />
                ))}
              </Ability>
            ))}
            <p className="paper-legend">● володіння</p>
          </Group>
        </section>

        <section className="sheet-col-main">
          <div className="sheet-row">
            <Pill value={signed(c.proficiencyBonus)} label="Майстерність" />
            <Pill value={c.passivePerception} label="Пасивна увага" />
          </div>
          <ArmorClass value={c.armorClass}>
            <div className="paper-legend">вбудований захист дроїда</div>
          </ArmorClass>

          <h2>Зброя й атаки</h2>
          <WeaponTable
            rows={c.attacks.map((a) => ({
              name: term('weapon', a.name),
              toHit: signed(a.toHit),
              damage: `${a.damage} ${narrow('damage', a.damageType)}`,
              under: 'вбудована',
            }))}
            blanks={1}
          />

          {(c.traits.length > 0 || c.feats.length > 0) && (
            <>
              <h2>Риси й здібності</h2>
              <div className="sheet-features">
                {c.traits.map((t) => <FeatureRow key={t} name={t} refresh="модуль" />)}
                {c.feats.map((f) => <FeatureRow key={f} name={term('feat', f)} refresh="риса" />)}
              </div>
            </>
          )}

          {defences.some(([, list]) => list.length > 0) && (
            <>
              <h2>Опір і вразливість</h2>
              {defences.filter(([, list]) => list.length > 0).map(([label, list]) => (
                <p className="sheet-trait" key={label}><span>{label}</span>{list.map((d) => term('damage', d)).join(', ')}</p>
              ))}
            </>
          )}
        </section>

        <section className="sheet-col-vitals">
          <Pill value={signed(c.initiative)} label="Ініціатива" />
          <Panel label="Швидкість і чуття" plain>
            <b>{feet(c.speed)}</b>
            {c.languages.length > 0 && <div className="paper-legend">Мови: {c.languages.map((l) => term('language', l)).join(', ')}</div>}
            {c.tool !== null && <div className="paper-legend">Вбудоване приладдя: {term('item', c.tool)}</div>}
          </Panel>
          <Vital label="Максимум ХП" value={`${c.maxHitPoints}${mark(c.fromSheet.maxHitPoints)}`} write={false}>
            <div className="paper-legend">
              на момент друку: {Math.max(0, c.maxHitPoints - lost)}
              {conditions.length > 0 ? ` · ${conditions.map((x) => term('condition', x)).join(', ')}` : ''}
            </div>
          </Vital>
          <Vital label="Поточні ХП" />
          <Vital label="Тимчасові ХП" />
          <Panel label="Кубики здоровʼя" plain>
            <div className="paper-skill">
              <span className="paper-what">{dice === null ? c.hitDice : `${dice[1]} × ${dice[2]}`}</span>
              {dice !== null && <Ticks total={Number(dice[1])} used={usedOf(state.hitDiceUsed, dice[2] as string)} />}
            </div>
          </Panel>
        </section>
      </div>

      <section className="sheet-bottom">
        <div>
          <h2>Як компаньйон бʼється</h2>
          {c.rules.map((rule) => <p key={rule} className="sheet-prose" lang="en">{rule}</p>)}
        </div>
        <Panel label="Нотатки">
          <div className="paper-lines" style={{ height: '27.6mm' }} />
        </Panel>
      </section>

      <footer className="sheet-foot">
        <span>{c.name} · Компаньйон</span>
        <span>
          сесія {String(session).padStart(2, '0')} · {printedAt.toLocaleDateString('uk-UA')}
          {anyFromSheet ? ' · ✎ з листа, не за книгою' : ''}
        </span>
      </footer>
    </Sheet>
  );
}

export function PrintSheet({
  sheet,
  state,
  glossary,
  mode,
  session,
  printedAt,
  full = false,
  descriptions,
  profile,
}: {
  sheet: SheetSummary;
  state: CharacterState;
  glossary: Record<string, string>;
  mode: TermMode;
  session: number;
  printedAt: Date;
  /** Print the pages that carry the book's text, not only the combat page (F-129). */
  full?: boolean;
  descriptions?: SheetDescriptions | undefined;
  profile?: CharacterProfile | undefined;
}): JSX.Element {
  const term = (kind: TermKind, english: string): string => showTerm(glossary, mode, kind, english);
  // The skills column is 56mm wide, and a bilingual skill name takes three lines there —
  // ten of those and the sheet needs a second page. English stays where a player looks a
  // thing up in the book (weapons, powers, maneuvers, conditions); skill names do not.
  const narrow = (kind: TermKind, english: string): string =>
    showTerm(glossary, mode === 'en' ? 'en' : 'uk', kind, english);
  // An item may be a weapon, and the glossary keeps weapons under their own kind; try
  // both before falling back to the book's English.
  const itemName = (english: string): string => {
    const asItem = term('item', english);
    return asItem === english ? term('weapon', english) : asItem;
  };
  /** A proficiency is a tool or a weapon by name, or a whole category ("Simple blasters"). */
  const proficiencyName = (english: string): string => {
    const asThing = itemName(english);
    return asThing === english ? term('proficiency', english) : asThing;
  };
  const d = sheet.details;
  // A hand edit on a number is marked, as on the GM card (F-043): paper must not hide it.
  const edited = (key: string): string =>
    sheet.handEdits.some((h) => h.key === key && h.verdict !== 'customItem') ? '✎' : '';
  const lost = num(state.hitPointsLost);
  const conditions = (Array.isArray(state.conditions) ? state.conditions : []) as string[];
  const classLine = sheet.classes
    .map((c) => `${term('class', c.name)} ${c.levels}${c.archetype === undefined ? '' : ` · ${term('archetype', c.archetype)}`}`)
    .join(' / ');
  // The marks on saves and skills (F-200), and the one line that says what they mean.
  const rollKeys = [...ABILITIES.map(({ key }) => `save:${key}`), ...sheet.skills.map((k) => `skill:${k.name}`)];
  const rolls = rollLegend(rollKeys.map((k) => sheet.rollModes?.[k]), rollKeys.flatMap((k) => sheet.rollModeWhy?.[k] ?? []));
  const skillsOf = (ability: string): typeof sheet.skills =>
    sheet.skills.filter((k) => SKILL_ABILITY[k.name] === ability);
  // As on the sample: the circle says "proficient", the diamond beside it says
  // "expertise" — two marks, not one symbol that means both.
  const mark = (proficiency: string): Mark => (proficiency === 'none' ? 'none' : 'proficient');

  const powerPages = d.casting.filter((c) => c.powers.length + c.customPowers.length > 0);

  return (
    <>
    <Sheet>
      <SheetHeader
        name={`${sheet.name}${edited('name')}`}
        caption="Імʼя персонажа"
        fields={[
          { label: 'Клас і рівень', value: classLine },
          { label: 'Вид', value: sheet.species === null ? '—' : term('species', sheet.species) },
          { label: 'Передісторія', value: d.background === null ? '—' : term('background', d.background) },
          { label: 'Світогляд', value: d.alignment === null ? '—' : term('alignment', d.alignment) },
        ]}
      />

      <div className="sheet-columns">
        <section className="sheet-col-abilities">
          <Group label="Характеристики, сейви й навички">
            {ABILITIES.map(({ key, short }) => (
              <Ability
                key={key}
                name={narrow('ability', key)}
                modifier={sheet.abilityModifiers[key] ?? 0}
                score={`${d.abilityScores[key] ?? 0}${edited(`ability:${key}`)}`}
              >
                <SkillRow
                  mark={d.proficientSaves.includes(key) ? 'proficient' : 'none'}
                  modifier={sheet.savingThrows[key] ?? 0}
                  name="Рятівний кидок"
                  roll={sheet.rollModes?.[`save:${key}`]}
                />
                {skillsOf(short).map((k) => (
                  <SkillRow
                    key={k.name}
                    mark={mark(k.proficiency)}
                    expertise={k.proficiency === 'Expertise'}
                    modifier={k.modifier}
                    name={narrow('skill', k.name)}
                    roll={sheet.rollModes?.[`skill:${k.name}`]}
                  />
                ))}
              </Ability>
            ))}
            <p className="paper-legend">● володіння · ◇ експертиза</p>
            {rolls !== null && <p className="paper-legend">{rolls}</p>}
          </Group>

        </section>

        <section className="sheet-col-main">
          <div className="sheet-row">
            <Pill value={signed(sheet.proficiencyBonus)} label="Майстерність" />
            <Pill value={sheet.passivePerception} label="Пасивна увага" />
          </div>
          <ArmorClass value={`${sheet.armorClass}${edited('armorClass')}`}>
            <div className="paper-legend">броня, щит, захист — на момент друку</div>
          </ArmorClass>

          <h2>Зброя й атаки</h2>
          <WeaponTable
            rows={sheet.attacks.map((a, i) => ({
              name: term('weapon', a.name),
              toHit: `${signed(a.toHit)}${edited(`attack:${i}`)}`,
              damage: `${a.damageDice} ${narrow('damage', a.damageType)}`,
              range: a.kind === 'melee' ? 'ближ.' : 'дал.',
              under: a.properties.map((prop) => propertyText(term, prop)).join(', '),
            }))}
            blanks={sheet.attacks.length < 4 ? 1 : 0}
          />

          {(d.feats.length > 0 || d.customFeatures.length > 0) && (
            <>
              <h2>Риси й здібності</h2>
              <div className="sheet-features">
                {d.feats.map((f) => <FeatureRow key={f} name={term('feat', f)} refresh="риса" />)}
                {d.customFeatures.map((f) => <FeatureRow key={f.name} name={term('feature', f.name)} refresh="здібність" />)}
              </div>
            </>
          )}

        </section>

        <section className="sheet-col-vitals">
          <Pill value={signed(sheet.initiative)} label="Ініціатива" />
          <Pill value={state.hasInspiration === true ? '★' : '☐'} label="Натхнення" />
          <Panel label="Швидкість і чуття" plain>
            <b>{d.speed.walk === null ? '—' : feet(d.speed.walk)}</b>
            {d.speed.other.map((o) => (
              <div key={o.kind} className="paper-legend">{MOVE[o.kind] ?? o.kind} {feet(o.feet)}</div>
            ))}
            {d.languages.length > 0 && <div className="paper-legend">Мови: {d.languages.map((l) => term('language', l)).join(', ')}</div>}
          </Panel>
          <Vital label="Максимум ХП" value={`${sheet.maxHitPoints}${edited('hitPoints')}`} write={false}>
            <div className="paper-legend">
              на момент друку: {Math.max(0, sheet.maxHitPoints - lost)}
              {num(state.exhaustion) > 0 ? ` · виснаження ${num(state.exhaustion)}` : ''}
              {conditions.length > 0 ? ` · ${conditions.map((c) => term('condition', c)).join(', ')}` : ''}
            </div>
          </Vital>
          <Vital label="Поточні ХП" />
          <Vital label="Тимчасові ХП" />
          <Panel label="Кубики здоровʼя" plain>
            {sheet.hitDice.map((h) => (
              <div key={h.size} className="paper-skill">
                <span className="paper-what">{h.count} × {h.size}</span>
                <Ticks total={h.count} used={usedOf(state.hitDiceUsed, h.size)} />
              </div>
            ))}
          </Panel>
          <Panel label="Рятівні від смерті" plain>
            <div className="paper-skill"><span className="paper-what">успіх</span><Ticks total={3} /></div>
            <div className="paper-skill"><span className="paper-what">провал</span><Ticks total={3} /></div>
          </Panel>

          {d.casting.map((c) => (
            <Panel key={`${c.kind}-${c.source}`} label={c.kind === 'force' ? 'Сила' : 'Техніка'}>
              <div className="paper-skill"><span className="paper-what">Поінти</span><b>{c.points}</b></div>
              <div className="paper-skill"><span className="paper-what">DC</span><b>{c.saveDC}</b></div>
              <div className="paper-skill"><span className="paper-what">Атака</span><b>{c.attack}</b></div>
              <div className="paper-skill"><span className="paper-what">Найвищий рівень</span><b>{levelNumber(c.maxPowerLevel)}</b></div>
              <div className="paper-legend">{term(sheet.classes.some((k) => k.name === c.source) ? 'class' : 'archetype', c.source)}</div>
            </Panel>
          ))}

          {sheet.superiority !== undefined && sheet.superiority !== null && (
            <Panel label="Суперіориті" plain>
              <div className="paper-skill">
                <span className="paper-what">{sheet.superiority.quantity} × {sheet.superiority.size}</span>
                <Ticks total={sheet.superiority.quantity} used={num(state.superiorityDiceUsed)} />
              </div>
              {sheet.maneuvers.map((m) => (
                <div key={m.name} className="paper-skill">
                  <span className="paper-what">{term('maneuver', m.name)}</span>
                  <span className="paper-note">{m.cost === 0 ? '—' : `${m.cost} куб.`}{m.saveDC === null ? '' : ` · DC ${m.saveDC}`}</span>
                </div>
              ))}
            </Panel>
          )}
        </section>
      </div>

      <section className="sheet-bottom">
        <div>
          <h2>Зброя під рукою</h2>
          <div className="sheet-gear">
            {sheet.equipment.filter((item) => item.equipped === true).map((item) => (
              <span key={item.name} className="sheet-gear-item">{itemName(item.name)}</span>
            ))}
            {sheet.equipment.every((item) => item.equipped !== true) && (
              <span className="paper-legend">у листі нічого не вдягнуто</span>
            )}
          </div>
          <p className="paper-legend">Решта речей — на сторінці «Персонаж»</p>
        </div>
        <Panel label="Нотатки">
          <div className="paper-lines" style={{ height: '27.6mm' }} />
        </Panel>
      </section>

      <Foot sheet={sheet} session={session} printedAt={printedAt} page="Бойова сторінка" />
    </Sheet>

    {full && (descriptions?.powers.length ?? 0) > 0 && (
      <Sheet>
        <SheetHeader
          name={sheet.name}
          caption="Сили й техніка — те, що вони роблять"
          fields={[
            { label: 'Клас і рівень', value: classLine },
            { label: 'Сторінка', value: 'Сили' },
          ]}
        />
        {powerPages.map((c) => (
          <section key={`nums-${c.kind}-${c.source}`}>
            <h2>
              {c.kind === 'force' ? 'Сила' : 'Техніка'} · {term(sheet.classes.some((k) => k.name === c.source) ? 'class' : 'archetype', c.source)}
            </h2>
            <p className="paper-legend">
              Поінти {c.points} · витрачено ______ · DC {c.saveDC} · атака {c.attack} · найвищий рівень{' '}
              {levelNumber(c.maxPowerLevel)}
            </p>
          </section>
        ))}
        <Entries entries={descriptions?.powers ?? []} term={term} />
        <Foot sheet={sheet} session={session} printedAt={printedAt} page="Сили" />
      </Sheet>
    )}

    {full && ((descriptions?.maneuvers.length ?? 0) > 0 || (descriptions?.features.length ?? 0) > 0) && (
      <Sheet>
        <SheetHeader
          name={sheet.name}
          caption="Маневри, риси й здібності"
          fields={[
            { label: 'Клас і рівень', value: classLine },
            { label: 'Сторінка', value: 'Здібності' },
          ]}
        />
        {(descriptions?.maneuvers.length ?? 0) > 0 && sheet.superiority !== undefined && sheet.superiority !== null && (
          <>
            <h2>Маневри · суперіориті {sheet.superiority.quantity} × {sheet.superiority.size}</h2>
            <Entries entries={descriptions?.maneuvers ?? []} term={term} />
          </>
        )}
        {(descriptions?.features.length ?? 0) > 0 && (
          <>
            <h2>Риси й здібності</h2>
            <Entries entries={descriptions?.features ?? []} term={term} />
          </>
        )}
        <Foot sheet={sheet} session={session} printedAt={printedAt} page="Здібності" />
      </Sheet>
    )}

    {!full && (powerPages.length > 0 || sheet.maneuvers.length > 0) && (
      <Sheet>
        <SheetHeader
          name={sheet.name}
          caption="Сили, маневри й те, чим вони коштують"
          fields={[
            { label: 'Клас і рівень', value: classLine },
            { label: 'Сторінка', value: 'Сили й маневри' },
          ]}
        />
        {powerPages.map((c) => (
          <section key={`page-${c.kind}-${c.source}`}>
            <h2>
              {c.kind === 'force' ? 'Сила' : 'Техніка'} · {term(sheet.classes.some((k) => k.name === c.source) ? 'class' : 'archetype', c.source)}
            </h2>
            <div className="sheet-row">
              <Pill value={c.points} label="Поінти" />
              <Pill value={levelNumber(c.maxPowerLevel)} label="Найвищий рівень" />
            </div>
            <p className="paper-legend">DC {c.saveDC} · атака {c.attack} · витрачено ______</p>
            <div className="sheet-powers wide">
              {[...c.powers.map((power) => term('power', power)),
                ...c.customPowers.map((power) => `${term('power', power)}*`)].map((name) => (
                  <p key={name}>{name}</p>
                ))}
            </div>
            {c.customPowers.length > 0 && <p className="paper-legend">* вписано руками, понад книгу</p>}
          </section>
        ))}
        {sheet.maneuvers.length > 0 && sheet.superiority !== undefined && sheet.superiority !== null && (
          <section>
            <h2>Маневри · суперіориті {sheet.superiority.quantity} × {sheet.superiority.size}</h2>
            <table className="paper-table maneuvers">
              <thead><tr><th>Маневр</th><th>Кубики</th><th>DC</th><th>&nbsp;</th></tr></thead>
              <tbody>
                {sheet.maneuvers.map((m) => (
                  <tr key={m.name}>
                    <td>{term('maneuver', m.name)}</td>
                    <td className="paper-num">{m.cost === 0 ? '—' : m.cost}</td>
                    <td className="paper-num">{m.saveDC === null ? '—' : m.saveDC}</td>
                    <td />
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        <Foot sheet={sheet} session={session} printedAt={printedAt} page="Сили й маневри" />
      </Sheet>
    )}
    {full && profile !== undefined && (
      <Sheet>
        <SheetHeader
          name={sheet.name}
          caption="Хто це"
          fields={[
            { label: 'Клас і рівень', value: classLine },
            { label: 'Сторінка', value: 'Персонаж' },
          ]}
        />

        <div className="sheet-who">
          <div>
            {profile.looks.length > 0 && (
              <>
                <h2>Зовнішність</h2>
                <div className="sheet-looks">
                  {profile.looks.map((row) => (
                    <div key={row.label}><span>{row.label}</span><b>{row.value}</b></div>
                  ))}
                </div>
              </>
            )}
            {profile.appearance !== '' && <p className="sheet-prose">{profile.appearance}</p>}

            {profile.traits.length > 0 && (
              <>
                <h2>Характер</h2>
                {profile.traits.map((row) => (
                  <p className="sheet-trait" key={row.label}><span>{row.label}</span>{row.value}</p>
                ))}
              </>
            )}

            {(profile.proficiencies.length > 0 || profile.languages.length > 0) && (
              <>
                <h2>Володіння й мови</h2>
                {profile.proficiencies.map((group) => (
                  <p className="sheet-trait" key={group.label}><span>{group.label}</span>{group.names.map(proficiencyName).join(', ')}</p>
                ))}
                {profile.languages.length > 0 && (
                  <p className="sheet-trait"><span>Мови</span>{[...new Set([...d.languages, ...profile.languages])].map((l) => term('language', l)).join(', ')}</p>
                )}
              </>
            )}
          </div>

          <div>
            <h2>Спорядження · {creditsOf(sheet.credits, state)} кредитів</h2>
            <table className="paper-table gear">
              <thead><tr><th>Річ</th><th>К-сть</th><th>При собі</th><th>&nbsp;</th></tr></thead>
              <tbody>
                {sheet.equipment.map((item) => (
                  <tr key={item.name}>
                    <td>{itemName(item.name)}</td>
                    <td className="paper-num">{item.quantity}</td>
                    <td>{item.equipped === true ? '✦' : ''}</td>
                    <td />
                  </tr>
                ))}
              </tbody>
            </table>
            {profile.notes !== '' && (
              <>
                <h2>Нотатки гравця</h2>
                <p className="sheet-prose">{profile.notes}</p>
              </>
            )}
          </div>
        </div>

        {profile.backstory !== '' && (
          <>
            <h2>Передісторія</h2>
            <div className="sheet-backstory">
              {profile.backstory.split(/\n{1,}/).filter((part) => part.trim() !== '').map((part) => (
                <p key={part.slice(0, 24)}>{part.trim()}</p>
              ))}
            </div>
          </>
        )}
        <Foot sheet={sheet} session={session} printedAt={printedAt} page="Персонаж" />
      </Sheet>
    )}
    </>
  );
}

/**
 * Powers, maneuvers and features as cards of one size (F-143).
 *
 * The owner's words: cards of equal size with a short description — action or bonus
 * action, duration, damage, the gist. A wall of the book's English is for the reference
 * in the app; on paper a player needs to find the thing in a second and know what it
 * does. The Ukrainian line comes from his own file, state/i18n/uk/summaries.json; where
 * there is none, the card shows the beginning of the book's text and says so.
 */
function Entries(
  { entries, term }: { entries: PrintEntry[]; term: (kind: TermKind, english: string) => string },
): JSX.Element {
  // Where a feature comes from — "Berserker 1", "Cathar", a background — by its glossary
  // word (F-157); anything else (a feat, a hand-written line) is already said in Ukrainian.
  const source = (from: string): string => {
    const m = /^(.*?)(?: (\d+))?$/.exec(from);
    const name = m?.[1] ?? from;
    for (const kind of ['class', 'archetype', 'species', 'background'] as const) {
      const said = term(kind, name);
      if (said !== name) return m?.[2] === undefined ? said : `${said} ${m[2]}`;
    }
    return from;
  };
  return (
    <div className="sheet-cards">
      {entries.map((entry) => (
        <article className="sheet-card" key={`${entry.from}-${entry.name}`}>
          <h3>{entry.kind === undefined ? entry.name : term(entry.kind, entry.name)}</h3>
          <p className="sheet-card-facts">
            {(entry.kind === 'power' ? entry.facts : [source(entry.from), ...entry.facts]).join(' · ')}
          </p>
          {entry.summary !== undefined && entry.summary !== '' ? (
            <p className="sheet-card-text">{entry.summary}</p>
          ) : entry.text === '' ? (
            <p className="sheet-card-text none">опису немає — дивись у довіднику</p>
          ) : (
            <p className="sheet-card-text book">{shortBook(entry.text)}</p>
          )}
        </article>
      ))}
    </div>
  );
}

/** The first sentences of the book's text, when nobody has written a Ukrainian line yet. */
function shortBook(text: string, max = 190): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '));
  return `${stop > max / 2 ? cut.slice(0, stop + 1) : cut.trimEnd()}…`;
}

/** The same line at the foot of every page of a sheet. */
function Foot({ sheet, session, printedAt, page }: {
  sheet: SheetSummary; session: number; printedAt: Date; page: string;
}): JSX.Element {
  return (
    <footer className="sheet-foot">
      <span>{sheet.name} · {page}</span>
      <span>
        сесія {String(session).padStart(2, '0')} · {printedAt.toLocaleDateString('uk-UA')}
        {sheet.handEdits.some((h) => h.verdict !== 'customItem') ? ' · ✎ правлено руками' : ''}
      </span>
    </footer>
  );
}
