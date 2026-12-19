// The paper kit (F-126): the twelve elements every printed sheet is built from.
//
// They are taken from the owner's own sample: the sw5e.com print of a character sheet,
// kept beside the other character sheets in his folder. The canon that explains each of
// them and when to use it is ПАПІР.md, in the design folder of the docs; the living
// showcase is `/?as=paper`.
//
// Why components and not plain markup in every sheet: the character sheet, the droid,
// the ship and the crew stations are four different sheets that must look like one
// family. When a shape is wrong it is wrong in one place.
import { useLayoutEffect, useRef, useState, type JSX, type ReactNode } from 'react';

/** Proficiency as the sample draws it: empty circle, filled circle, diamond. */
export type Mark = 'none' | 'proficient' | 'expertise';

const MARK: Record<Mark, string> = { none: '○', proficient: '●', expertise: '◆' };

export const signed = (n: number): string => (n >= 0 ? `+${n}` : String(n));

/**
 * A drawn frame behind a box: the sample's shapes are not rectangles, and a CSS border
 * cannot bow, notch or point. The path is drawn in a 100×100 box and stretched to
 * whatever size the box has; `non-scaling-stroke` keeps the line the same weight
 * everywhere, so a wide panel and a narrow one look like the same pen drew them.
 */
export const FRAME = {
  /** A panel: straight sides, both edges bowed, as the sample's boxes are. */
  panel: 'M1 5 Q50 0.5 99 5 V92 Q50 99.5 1 92 Z',
  /** The same without the bow, for small boxes where a curve would look like a bulge. */
  plain: 'M1 2 H99 V98 H1 Z',
  /** An ability: corners cut at the top, bottom bowed under the score. */
  shield: 'M8 2 H92 L99 9 V86 Q50 98 1 86 V9 Z',
  /** Armour class: the one five-sided shape on the sheet. */
  ac: 'M2 2 H98 V60 L50 98 L2 60 Z',
  /** The name of the character: a plate with both ends pointed inward. */
  name: 'M5 1 H95 L99 50 L95 99 H5 L1 50 Z',
  /** A number in its own small plate, beside a banner. */
  pill: 'M6 2 H94 L99 9 V88 Q50 98 1 88 V9 Z',
} as const;

export function Frame({ shape }: { shape: keyof typeof FRAME }): JSX.Element {
  return (
    <svg className="paper-frame" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path d={FRAME[shape]} />
    </svg>
  );
}


/** 1 · A panel with a bowed bottom and its caption below, outside the frame. */
export function Panel(
  { label, children, plain = false, className = '' }:
  { label?: string; children?: ReactNode; plain?: boolean; className?: string },
): JSX.Element {
  return (
    <div className={`paper-panel${plain ? ' plain' : ''}${className === '' ? '' : ` ${className}`}`}>
      <div className="paper-panel-body">
        <Frame shape={plain ? 'plain' : 'panel'} />
        <div className="paper-panel-inner">{children}</div>
      </div>
      {label !== undefined && <div className="paper-caption">{label}</div>}
    </div>
  );
}

/** 2 · A dashed group: several panels under one caption. */
export function Group({ label, children }: { label?: string; children: ReactNode }): JSX.Element {
  return (
    <div className="paper-group">
      <div className="paper-group-body">{children}</div>
      {label !== undefined && <div className="paper-caption">{label}</div>}
    </div>
  );
}

/** 3 + 4 · An ability: shield with the modifier and score, red name banner, rows under it. */
export function Ability(
  { name, modifier, score, children }:
  { name: string; modifier: number; score: number | string; children?: ReactNode },
): JSX.Element {
  return (
    <div className="paper-ability">
      <div className="paper-shield">
        <Frame shape="shield" />
        <div className="paper-mod">{signed(modifier)}</div>
        <span className="paper-score">{score}</span>
      </div>
      <div>
        <div className="paper-banner">{name}</div>
        <div className="paper-ability-rows">{children}</div>
      </div>
    </div>
  );
}

/** Advantage, disadvantage, or both on the roll (F-200): the armour's or an effect's. */
export type RollMark = 'advantage' | 'disadvantage' | 'both';
export const ROLL_MARK: Record<RollMark, string> = { advantage: '▲', disadvantage: '▼', both: '▲▼' };
const ROLL_WORDS: Record<RollMark, string> = { advantage: 'перевага', disadvantage: 'недолік', both: 'гасять одне одного' };

/** The legend for the marks that are on this page, with where they come from; null when none is. */
export function rollLegend(marks: (RollMark | undefined)[], why: string[]): string | null {
  const used = (['disadvantage', 'advantage', 'both'] as const).filter((m) => marks.includes(m));
  if (used.length === 0) return null;
  const from = [...new Set(why)];
  return `${used.map((m) => `${ROLL_MARK[m]} ${ROLL_WORDS[m]}`).join(' · ')}${from.length === 0 ? '' : ` (${from.join('; ')})`}`;
}

/** 5 · One line of a skill or a saving throw. */
export function SkillRow(
  { mark, expertise = false, modifier, name, note, roll }:
  { mark: Mark; expertise?: boolean; modifier: number; name: string; note?: string; roll?: RollMark | undefined },
): JSX.Element {
  return (
    <div className="paper-skill">
      <span className="paper-marks">{MARK[mark]}{expertise ? ' ◇' : ''}{roll === undefined ? '' : ` ${ROLL_MARK[roll]}`}</span>
      <span className="paper-value">{signed(modifier)}</span>
      <span className="paper-what">{name}</span>
      {note !== undefined && <span className="paper-note">{note}</span>}
    </div>
  );
}

/** 6 · A framed number with a banner beside it: proficiency bonus, initiative. */
export function Pill(
  { value, label, loud = false }: { value: ReactNode; label: string; loud?: boolean },
): JSX.Element {
  return (
    <div className="paper-pill">
      <div className="paper-pill-value"><Frame shape="pill" /><span>{value}</span></div>
      <div className={`paper-banner wide${loud ? '' : ' quiet'}`}>{label}</div>
    </div>
  );
}

/** 7 · Armor class: the one five-sided frame on the sheet. */
export function ArmorClass({ value, children }: { value: ReactNode; children?: ReactNode }): JSX.Element {
  return (
    <div className="paper-ac">
      <div className="paper-ac-value"><Frame shape="ac" /><span>{value}</span></div>
      <div style={{ flex: 1 }}>
        <div className="paper-banner wide quiet">Клас броні</div>
        {children}
      </div>
    </div>
  );
}

/** 8 · A vital: the computed number, and a ruled line for the one that changes in play. */
export function Vital(
  { label, value, write = true, children }:
  { label: string; value?: ReactNode; write?: boolean; children?: ReactNode },
): JSX.Element {
  return (
    <div className="paper-vital">
      <Frame shape="plain" />
      <div className="paper-vital-top">
        <span className="paper-vital-label">{label}</span>
        {value !== undefined && <span className="paper-vital-value">{value}</span>}
      </div>
      {children}
      {write && <div className="paper-vital-line" />}
    </div>
  );
}

/** 9 · Boxes to tick: what is spent is crossed, what is left is empty. */
export function Ticks({ total, used = 0 }: { total: number; used?: number }): JSX.Element {
  const spent = Math.max(0, Math.min(used, total));
  return (
    <span className="paper-ticks">
      {'☒'.repeat(spent)}{'☐'.repeat(Math.max(0, total - spent))}
    </span>
  );
}

export interface WeaponRow {
  name: string;
  toHit: string;
  damage: string;
  range?: string;
  /** The narrow line under the row: properties, notes, what the book says. */
  under?: string;
}

/** 10 · The weapon table, with each weapon's properties on a narrow row beneath it. */
export function WeaponTable({ rows, blanks = 0 }: { rows: WeaponRow[]; blanks?: number }): JSX.Element {
  return (
    <table className="paper-table">
      <thead>
        <tr><th>Зброя</th><th>Атака</th><th>Шкода</th><th>Вид</th></tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <Fragmentish key={row.name}>
            <tr>
              <td>{row.name}</td>
              <td className="paper-num">{row.toHit}</td>
              <td className="paper-num">{row.damage}</td>
              <td>{row.range ?? ''}</td>
            </tr>
            {row.under !== undefined && row.under !== '' && (
              <tr className="paper-under"><td colSpan={4}>{row.under}</td></tr>
            )}
          </Fragmentish>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <tr key={`blank-${i}`}><td>&nbsp;</td><td /><td /><td /></tr>
        ))}
      </tbody>
    </table>
  );
}

/** A table needs its two rows adjacent, and a `<div>` between them would break it. */
function Fragmentish({ children }: { children: ReactNode }): JSX.Element {
  return <>{children}</>;
}

/** 11 · A feature with how it comes back and boxes for its uses. */
export function FeatureRow(
  { name, refresh, uses, used = 0 }:
  { name: string; refresh?: string; uses?: number; used?: number },
): JSX.Element {
  return (
    <div className="paper-feature">
      <span className="paper-what">{name}</span>
      {refresh !== undefined && <span className="paper-refresh">{refresh}</span>}
      {uses !== undefined && uses > 0 && <Ticks total={uses} used={used} />}
    </div>
  );
}

export interface HeaderField { label: string; value: ReactNode }

/** 12 · The head of a sheet: the name in a pointed frame, the fields beside it. */
export function SheetHeader(
  { name, caption, fields }:
  { name: string; caption: string; fields: HeaderField[] },
): JSX.Element {
  return (
    <header className="paper-head">
      <div>
        <div className="paper-name"><Frame shape="name" /><span>{name}</span></div>
        <div className="paper-caption">{caption}</div>
      </div>
      <div className="paper-fields">
        {fields.map((field) => (
          <div className="paper-field" key={field.label}>
            <b>{field.value}</b>
            <span>{field.label}</span>
          </div>
        ))}
      </div>
    </header>
  );
}

/** A field to fill in by hand: ruled lines and nothing else. */
export function WriteField({ label, lines = 3 }: { label: string; lines?: number }): JSX.Element {
  return (
    <Panel label={label}>
      <div className="paper-lines" style={{ height: `${lines * 4.7}mm` }} />
    </Panel>
  );
}

/** One A4 page. Every printed sheet is one or more of these. */
/** An A4 page, as paper.css draws it: 296mm, so rounding never spills into a blank page. */
export const SHEET_MM = 296;
/** How far a page may shrink to stay one page: below this the text gets cramped. */
export const MIN_FIT = 0.85;

/**
 * The scale a sheet takes to fit one page (F-151). A page that came out taller than A4
 * shrinks in proportion, never below MIN_FIT and never back up, so measuring again cannot
 * swing it; one that fits keeps what it has.
 */
export function fitScale(heightMm: number, scale: number): number {
  if (heightMm <= SHEET_MM + 0.5) return scale;
  const wanted = Math.floor(scale * (SHEET_MM / heightMm) * 100) / 100;
  return Math.max(MIN_FIT, Math.min(wanted, Math.round((scale - 0.01) * 100) / 100));
}

/**
 * One page. Long text (a full features list, a long gear list) used to run past A4, and
 * the browser cut the page: the tail went onto a page of its own, with no header. Now the
 * page measures itself once drawn and, if it is too tall, shrinks a little — the whole
 * page, header included, with its width and height set so it stays exactly A4 (F-151).
 */
export function Sheet({ children }: { children: ReactNode }): JSX.Element {
  const ref = useRef<HTMLElement>(null);
  const [scale, setScale] = useState(1);
  // Measured after every drawing on purpose: fitScale only ever shrinks, so it stops by itself.
  // oxlint-disable-next-line react/exhaustive-deps
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const heightMm = element.getBoundingClientRect().height / (96 / 25.4);
    const next = fitScale(heightMm, scale);
    if (next !== scale) setScale(next);
  });
  const style = scale === 1 ? undefined : { zoom: scale, width: `${(210 / scale).toFixed(2)}mm`, minHeight: `${(SHEET_MM / scale).toFixed(2)}mm` };
  return <article ref={ref} className="paper paper-sheet" style={style} data-fit={scale === 1 ? undefined : scale}>{children}</article>;
}
