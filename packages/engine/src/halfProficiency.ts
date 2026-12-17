// Half the proficiency bonus on checks that do not already include it (F-178).
//
// The books give this to a few classes in one sentence. The Sentinel's is "Led by the
// Force": "You can add half your proficiency bonus to any ability check you make that
// doesn't already include your proficiency bonus." At Sentinel 4 that is +1 on twelve of
// Alister's eighteen skills, and the app was not adding it.
//
// **This is a decision, not a bug fix** (the owner, 13.12.2026, docs/ЩО-МУСИТЬ-ЛЮДИНА.md). sw5e.com does not
// add it either, and the golden test's numbers were copied from sw5e.com by hand — so
// adding it means knowingly parting ways with the source ADR 0001 calls our native
// format, on exactly twelve numbers. The owner chose the book. The twelve numbers in
// tests/golden/alister.expected.json are rewritten with a line saying why, so the next
// session does not "fix" them back.
//
// What the engine does NOT decide: the book says "you CAN add" — a choice, and ADR 0007
// keeps choices with the player. The number here is the one the sheet shows, and every
// screen that shows it also shows where it came from (F-042), so a player who chooses
// not to use it can see what to leave out.
import type { Compendium } from '../../compendium/src/index.js';

/** One class feature that grants it, read from the book rather than written out here. */
const RULES: { className: string; feature: string; level: number }[] = [
  // Sentinel 1. The sentence itself is checked below; a change in the books shows up as
  // the bonus quietly going away, with a warning, rather than as a wrong number.
  { className: 'Sentinel', feature: 'Led by the Force', level: 1 },
];

export interface HalfProficiency {
  /** The feature's name, as the book writes it. */
  feature: string;
  /** The class it comes from. */
  from: string;
  /** What it adds to a check that has no proficiency in it: half the bonus, rounded down. */
  bonus: number;
  /** The book's own sentence, for the hint beside the number. */
  sentence: string;
}

/** The book's text for a class feature, by the key the archive gives it. */
function featureText(compendium: Compendium, className: string, feature: string): string {
  const owner = compendium.get('class', className.toLowerCase());
  if (owner === undefined) return '';
  const prefix = `class-${owner.key}-`;
  const doc = compendium.all('feature').find((f) => f.key.startsWith(prefix) && f['name'] === feature);
  return String(doc?.['description'] ?? '')
    .split('\n')
    .filter((line) => !/^_\*\*.*_$/.test(line.trim()))
    .join(' ')
    .trim();
}

/**
 * Whether this character adds half their proficiency bonus to checks without proficiency,
 * and how much that is. Null when no class of theirs grants it.
 *
 * The book is the source: the feature's own sentence must still say "half your proficiency
 * bonus" about an "ability check". If the archive ever stops saying that, the engine says
 * so in a warning and adds nothing.
 */
export function halfProficiency(
  classes: { name: string; levels: number }[],
  proficiencyBonus: number,
  compendium: Compendium,
  warnings: string[] = [],
): HalfProficiency | null {
  for (const rule of RULES) {
    const cls = classes.find((c) => c.name === rule.className && c.levels >= rule.level);
    if (cls === undefined) continue;
    const sentence = featureText(compendium, rule.className, rule.feature);
    const says = /half (your|their) proficiency bonus/i.test(sentence) && /ability check/i.test(sentence);
    if (!says) {
      warnings.push(
        `${rule.feature}: у книзі більше не сказано про половину бонусу майстерності на перевірки `
        + '— половину не додаю, подивись сам',
      );
      continue;
    }
    return {
      feature: rule.feature,
      from: rule.className,
      bonus: Math.floor(proficiencyBonus / 2),
      sentence,
    };
  }
  return null;
}
