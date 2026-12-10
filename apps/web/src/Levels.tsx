// Levels on the GM card (F-134): the choices a sheet never recorded, and what the next
// level of each class gives. Both come from the engine on the server, inside the sheet
// summary; this only shows them.
//
// A gap is a chip naming what is owed (an unspent level). Pressing it says what has to be
// chosen and, where the book names them, the options. Making the choice is F-135…F-138;
// here the GM sees that it is owed and what it is.
import type { JSX } from 'react';
import type { ChoiceGap, LevelGain, TermKind } from '@holotable/protocol';

const signed = (n: number): string => (n >= 0 ? `+${n}` : String(n));

/** The choices still owed, one chip each; a chip opens to say what to choose. */
export function ChoiceGaps({ gaps }: { gaps: ChoiceGap[] }): JSX.Element | null {
  if (gaps.length === 0) return null;
  return (
    <div className="choice-gaps">
      {gaps.map((gap) => (
        <details key={`${gap.kind}-${gap.text}`} className={`choice-gap ${gap.kind}`}>
          <summary>⬆ {gap.text}</summary>
          <p>Треба вибрати: {gap.choose}.</p>
          {gap.options !== undefined && gap.options.length > 0 && (
            <p className="hint">Варіанти: {gap.options.join(' · ')}</p>
          )}
        </details>
      ))}
    </div>
  );
}

/** What one more level of each class gives, folded under the card. */
export function NextLevels({
  gains,
  term,
}: {
  gains: LevelGain[];
  term: (kind: TermKind, english: string) => string;
}): JSX.Element | null {
  if (gains.length === 0) return null;
  return (
    <details className="next-level">
      <summary>Наступний рівень</summary>
      {gains.map((gain) => (
        <div key={gain.className} className="next-level-class">
          <p>
            <b>{term('class', gain.className)} {gain.level}</b>
            <small> · рівень персонажа {gain.totalLevel}</small>
          </p>
          <ul>
            {gain.proficiencyBonus.to !== gain.proficiencyBonus.from && (
              <li>Бонус майстерності {signed(gain.proficiencyBonus.from)} → {signed(gain.proficiencyBonus.to)}</li>
            )}
            {gain.hitDie !== null && (
              <li>ХП: d{gain.hitDie.faces} (або {gain.hitDie.average}) + модифікатор Статури</li>
            )}
            {gain.features.map((f) => (
              <li key={`${f.from}-${f.name}`}>
                {f.name}
                <small> · {f.from === gain.className ? term('class', f.from) : term('archetype', f.from)}{f.again === true ? ' · посилюється' : ''}</small>
              </li>
            ))}
            {gain.improvement && <li>Приріст характеристик: дві по +1 (або одна +2) — чи риса</li>}
            {gain.archetype && <li>Вибір архетипу</li>}
            {gain.changes.map((c) => (
              <li key={c.label}>{c.label}: {c.from} → {c.to}</li>
            ))}
          </ul>
        </div>
      ))}
    </details>
  );
}
