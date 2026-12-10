// Levels on the GM card (F-134): the choices a sheet never recorded, and what the next
// level of each class gives. Both come from the engine on the server, inside the sheet
// summary; this only shows them.
//
// A gap is a chip naming what is owed (an unspent level). Pressing it says what has to be
// chosen and, where the book names them, the options. Making the choice is F-135…F-138;
// here the GM sees that it is owed and what it is.
import type { JSX } from 'react';
import type { ChoiceGap, LevelGain, Question, RawChoice, TermKind } from '@holotable/protocol';

const signed = (n: number): string => (n >= 0 ? `+${n}` : String(n));

const ABILITY_UK: Record<string, string> = {
  Strength: 'Сила', Dexterity: 'Спритність', Constitution: 'Статура',
  Intelligence: 'Інтелект', Wisdom: 'Мудрість', Charisma: 'Харизма',
};

/**
 * The choices still owed, one chip each; a chip opens to say what to choose. Where the
 * app knows the field the choice belongs in (F-135), the options are buttons that write
 * it into the character's file — after a yes, since it is the owner's file.
 */
export function ChoiceGaps({
  gaps,
  who = '',
  write,
  ask,
  asked = [],
}: {
  gaps: ChoiceGap[];
  /** The character's name, for the question before writing. */
  who?: string;
  write?: (choice: RawChoice) => void;
  /** Send this gap to the player's phone as one question (F-138). */
  ask?: (gap: ChoiceGap) => void;
  /** The gaps already asked and not answered, by their text. */
  asked?: string[];
}): JSX.Element | null {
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
          {write !== undefined && gap.write !== undefined && (
            <p className="buttons choice-write">
              {gap.write.abilities.map((ability) => (
                <button
                  key={ability}
                  type="button"
                  onClick={() => {
                    const uk = ABILITY_UK[ability] ?? ability;
                    if (confirm(`Записати в лист${who === '' ? '' : ` ${who}`}: +1 ${uk}? Відкотити можна в «Що сталося».`)) {
                      write(gap.write?.kind === 'feat-ability'
                        ? { kind: 'feat-ability', feat: gap.write.feat ?? '', ability }
                        : { kind: 'species-ability', ability });
                    }
                  }}
                >
                  +1 {ABILITY_UK[ability] ?? ability}
                </button>
              ))}
            </p>
          )}
          {ask !== undefined && (gap.write !== undefined || gap.kind === 'unspent-level') && (
            asked.includes(gap.text)
              ? <p className="hint">Спитано на телефоні — чекаємо відповіді.</p>
              : <p className="buttons"><button type="button" className="choice-ask" onClick={() => ask(gap)}>запитати гравця</button></p>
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

/**
 * The questions on a phone (F-138): one owed choice each, with its options as buttons.
 * The answer goes straight into the sheet, because the GM asked for it.
 */
export function PhoneQuestions({
  questions,
  answer,
}: {
  questions: Question[];
  answer: (question: string, ability: string) => void;
}): JSX.Element | null {
  if (questions.length === 0) return null;
  return (
    <section className="phone-questions ds-glass">
      {questions.map((q) => (
        <div key={q.id} className="phone-question">
          <h2>⬆ Майстер питає</h2>
          <p>{q.text.replace(/^не вибрано приріст: /, 'Приріст від: ')}. Вибери, {q.choose}.</p>
          <p className="buttons">
            {q.write.abilities.map((ability) => (
              <button
                key={ability}
                type="button"
                onClick={() => {
                  if (confirm(`+1 ${ABILITY_UK[ability] ?? ability} — так?`)) answer(q.id, ability);
                }}
              >
                +1 {ABILITY_UK[ability] ?? ability}
              </button>
            ))}
          </p>
        </div>
      ))}
    </section>
  );
}
