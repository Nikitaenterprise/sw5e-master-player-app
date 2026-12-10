// The parts in a weapon, under it on the sheet (F-088): what each one gives, and whether
// the app counts it or the table applies it by hand. Nothing put in — nothing shown.
import type { JSX } from 'react';
import type { WeaponPart } from '@holotable/protocol';

export function WeaponPartsLine({ parts }: { parts: WeaponPart[] | undefined }): JSX.Element | null {
  if (parts === undefined || parts.length === 0) return null;
  return (
    <ul className="weapon-parts">
      {parts.map((p, i) => (
        <li key={`${p.name}-${i}`}>
          <b>{p.name}</b>
          {p.counted.length > 0 && <>: {p.counted.join(', ')}</>}
          {p.byHand !== undefined && <span className="by-hand"> · руками: {p.byHand}</span>}
          {p.unknown === true && <span className="by-hand"> · немає ні в книзі, ні серед хомбрю-предметів</span>}
          {p.mismatch !== undefined && <span className="mismatch"> · ⚠ {p.mismatch}</span>}
        </li>
      ))}
    </ul>
  );
}
