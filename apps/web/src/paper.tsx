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
import type { JSX, ReactNode } from 'react';

/** Proficiency as the sample draws it: empty circle, filled circle, diamond. */
export type Mark = 'none' | 'proficient' | 'expertise';

const MARK: Record<Mark, string> = { none: '○', proficient: '●', expertise: '◆' };

export const signed = (n: number): string => (n >= 0 ? `+${n}` : String(n));

/** 1 · A panel with a bowed bottom and its caption below, outside the frame. */
export function Panel(
  { label, children, plain = false, className = '' }:
  { label?: string; children?: ReactNode; plain?: boolean; className?: string },
): JSX.Element {
  return (
    <div className={`paper-panel${plain ? ' plain' : ''}${className === '' ? '' : ` ${className}`}`}>
      <div className="paper-panel-body">{children}</div>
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

/** 5 · One line of a skill or a saving throw. */
export function SkillRow(
  { mark, expertise = false, modifier, name, note }:
  { mark: Mark; expertise?: boolean; modifier: number; name: string; note?: string },
): JSX.Element {
  return (
    <div className="paper-skill">
      <span className="paper-marks">{MARK[mark]}{expertise ? ' ◇' : ''}</span>
      <span className="paper-value">{signed(modifier)}</span>
      <span className="paper-what">{name}</span>
      {note !== undefined && <span className="paper-note">{note}</span>}
    </div>
  );
}

/** 6 · A framed number with a banner beside it: proficiency bonus, initiative. */
export function Pill({ value, label }: { value: ReactNode; label: string }): JSX.Element {
  return (
    <div className="paper-pill">
      <div className="paper-pill-value">{value}</div>
      <div className="paper-banner wide">{label}</div>
    </div>
  );
}

/** 7 · Armor class: the one five-sided frame on the sheet. */
export function ArmorClass({ value, children }: { value: ReactNode; children?: ReactNode }): JSX.Element {
  return (
    <div className="paper-ac">
      <div className="paper-ac-value">{value}</div>
      <div style={{ flex: 1 }}>
        <div className="paper-banner wide">Клас броні</div>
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
        <tr><th>Зброя</th><th>Влучання</th><th>Шкода</th><th>Дальність</th></tr>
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
        <div className="paper-name"><span>{name}</span></div>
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
export function Sheet({ children }: { children: ReactNode }): JSX.Element {
  return <article className="paper paper-sheet">{children}</article>;
}
