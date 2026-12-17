// The text behind the names on a printed sheet (F-129).
//
// The owner asked for a sheet that replaces the phone: not a list of power names, but
// what each of them actually does. Every word here comes out of the archive when the
// sheet is asked for — nothing is stored (ADR 0003), and nothing is retold in our own
// words, because at the table the book's wording is what people argue about.
import type { Compendium, CompendiumDoc } from '@holotable/compendium';
import { termKey, type PrintEntry, type SheetDescriptions, type SheetSummary, type TermKind } from '@holotable/protocol';
import { plain } from './reference.js';
import { classOptions, FEATURE_TYPES } from './termIndex.js';

/** Feet as the books give them, with metres beside them, as on the sheet. */
function distance(text: string): string {
  return text.replace(/(\d+)[\s-]*(?:feet|foot|ft\.?)/gi, (_, n: string) => `${n} фт (${Math.round(Number(n) * 0.3)} м)`);
}

const PERIOD: Record<string, string> = {
  action: 'дія', 'bonus action': 'бонусна дія', bonusaction: 'бонусна дія', reaction: 'реакція',
  minute: 'хвилина', hour: 'година', special: 'особливий',
};

/** A range the table knows is translated; a distance keeps its number and gains metres. */
const RANGE: Record<string, string> = {
  self: 'на себе', touch: 'дотик', varies: 'різна', unlimited: 'необмежена', sight: 'у межах зору',
};

const DURATION: Record<string, string> = {
  instantaneous: 'миттєва', special: 'особлива', 'until dispelled': 'доки не розвіяно',
};

const UNITS: [RegExp, (n: string) => string][] = [
  [/^up to (\d+) rounds?$/i, (n) => `до ${n} раунд.`],
  [/^up to (\d+) minutes?$/i, (n) => `до ${n} хв`],
  [/^up to (\d+) hours?$/i, (n) => `до ${n} год`],
  [/^(\d+) rounds?$/i, (n) => `${n} раунд.`],
  [/^(\d+) minutes?$/i, (n) => `${n} хв`],
  [/^(\d+) hours?$/i, (n) => `${n} год`],
  [/^(\d+) days?$/i, (n) => `${n} діб`],
];

/** A duration the tables know is translated; anything else stays as the book has it. */
function duration(text: string): string {
  const known = DURATION[text.toLowerCase()];
  if (known !== undefined) return known;
  for (const [pattern, say] of UNITS) {
    const found = pattern.exec(text.trim());
    if (found?.[1] !== undefined) return say(found[1]);
  }
  return distance(text);
}

/** A casting time by its period; a period the table above does not know keeps the book's text. */
function castingTime(value: unknown): string | null {
  if (value === null || typeof value !== 'object') return typeof value === 'string' ? value : null;
  const o = value as Record<string, unknown>;
  const period = typeof o['period'] === 'string'
    ? PERIOD[o['period'].toLowerCase()] ?? PERIOD[o['period'].replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()]
    : undefined;
  return period ?? (typeof o['text'] === 'string' ? o['text'] : null);
}

/** A range as the sheet says it: known words translated, distances in both units. */
function range(text: string): string {
  const known = RANGE[text.trim().toLowerCase()];
  if (known !== undefined) return known;
  const self = /^self\s*\((.+)\)$/i.exec(text.trim());
  if (self?.[1] !== undefined) return `на себе (${distance(self[1]).replace(/cone/i, 'конус').replace(/radius/i, 'радіус').replace(/line/i, 'лінія')})`;
  return distance(text);
}

/** The line of facts under a power's name. */
function powerFacts(doc: CompendiumDoc): string[] {
  const facts: string[] = [];
  const level = doc['level'];
  if (typeof level === 'number') facts.push(level === 0 ? 'за бажанням' : `${level} рівень`);
  const time = castingTime(doc['castingTime']);
  if (time !== null) facts.push(time);
  if (typeof doc['range'] === 'string') facts.push(range(doc['range']));
  if (typeof doc['duration'] === 'string') facts.push(duration(doc['duration']));
  if (doc['concentration'] === true) facts.push('концентрація');
  return facts;
}

/** A description without the "_**Berserker:** 3rd level_" line, which says when, not what. */
function bookText(doc: CompendiumDoc | undefined): string {
  const text = typeof doc?.['description'] === 'string' ? doc['description'] : '';
  return plain(text.split('\n').filter((line) => !/^_\*\*.*_$/.test(line.trim())).join('\n'));
}

/** The level a class or archetype feature is gained at, from the end of its key. */
function levelOf(doc: CompendiumDoc): number {
  return Number(/-(\d+)$/.exec(doc.key)?.[1] ?? 1);
}

/** Features of one owner (a class, an archetype, a species), up to the level reached. */
function featuresOf(
  compendium: Compendium,
  grantedBy: string,
  name: string,
  level: number,
): CompendiumDoc[] {
  return compendium.all('feature')
    .filter((doc) => doc['grantedBy'] === grantedBy && doc['grantedByName'] === name)
    .filter((doc) => (grantedBy === 'species' ? true : levelOf(doc) <= level))
    // The improvements themselves are a choice, not a text worth printing.
    .filter((doc) => doc.name !== 'Ability Score Improvement')
    .sort((a, b) => levelOf(a) - levelOf(b));
}

/** Everything one character has, with the book's words for each of it. */
/** A feature has no term kind of its own, so its line is keyed the same way by hand. */
function summaryKey(kind: TermKind | 'feature', name: string): string {
  return kind === 'feature'
    ? `feature.${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`
    : termKey(kind, name);
}

export function describeSheet(
  sheet: SheetSummary,
  compendium: Compendium,
  summaries: Record<string, string> = {},
): SheetDescriptions {
  const said = (kind: TermKind | 'feature', name: string): { summary?: string } => {
    const line = summaries[summaryKey(kind, name)];
    return line === undefined || line === '' ? {} : { summary: line };
  };
  const powers: PrintEntry[] = [];
  for (const casting of sheet.details.casting) {
    // Both force and tech powers live under one type in the archive.
    for (const name of casting.powers) {
      const doc = compendium.get('power', name);
      powers.push({
        name,
        kind: 'power',
        from: casting.source,
        facts: doc === undefined ? [] : powerFacts(doc),
        text: bookText(doc),
        ...said('power', name),
      });
    }
    for (const name of casting.customPowers) {
      powers.push({ name, kind: 'power', from: casting.source, facts: ['вписано руками'], text: '', ...said('power', name) });
    }
  }

  const maneuvers: PrintEntry[] = sheet.maneuvers.map((maneuver) => {
    const doc = compendium.get('maneuver', maneuver.name);
    const facts = [maneuver.cost === 0 ? 'без кубика' : `${maneuver.cost} кубик суперіориті`];
    if (maneuver.saveDC !== null) facts.push(`DC ${maneuver.saveDC}`);
    return { name: maneuver.name, kind: 'maneuver', from: 'маневр', facts, text: bookText(doc), ...said('maneuver', maneuver.name) };
  });

  const features: PrintEntry[] = [];
  for (const cls of sheet.classes) {
    for (const doc of featuresOf(compendium, 'class', cls.name, cls.levels)) {
      features.push({ name: doc.name, kind: 'feature', from: `${cls.name} ${levelOf(doc)}`, facts: [], text: bookText(doc), ...said('feature', doc.name) });
    }
    if (cls.archetype !== undefined) {
      for (const doc of featuresOf(compendium, 'archetype', cls.archetype, cls.levels)) {
        features.push({ name: doc.name, kind: 'feature', from: `${cls.archetype} ${levelOf(doc)}`, facts: [], text: bookText(doc), ...said('feature', doc.name) });
      }
    }
  }
  if (sheet.species !== null) {
    for (const doc of featuresOf(compendium, 'species', sheet.species, 20)) {
      features.push({ name: doc.name, kind: 'feature', from: sheet.species, facts: [], text: bookText(doc), ...said('feature', doc.name) });
    }
  }
  for (const feat of sheet.details.feats) {
    features.push({ name: feat, kind: 'feat', from: 'риса', facts: [], text: bookText(compendium.get('feat', feat)), ...said('feature', feat) });
  }
  if (sheet.details.background !== null) {
    const doc = compendium.get('background', sheet.details.background);
    const feature = doc?.['feature'];
    if (typeof feature === 'object' && feature !== null) {
      const f = feature as Record<string, unknown>;
      features.push({
        name: typeof f['name'] === 'string' ? f['name'] : 'Передісторія',
        ...(typeof f['name'] === 'string' ? { kind: 'feature' as const } : {}),
        from: sheet.details.background,
        facts: [],
        text: plain(typeof f['description'] === 'string' ? f['description'] : ''),
      });
    }
  }
  // Written in by hand on sw5e.com: the name is all the archive knows about it.
  const options = new Set(classOptions(compendium));
  // Often it is a book feature after all (a lightsaber form, a fighting style): then it
  // gets its glossary word like any other (F-154); a name the book does not know stays.
  for (const own of sheet.details.customFeatures) {
    const plainName = own.name.replace(/’/g, "'").trim();
    const known = FEATURE_TYPES.some((type) => compendium.get(type, plainName) !== undefined) || options.has(plainName);
    // The sheet's own text now travels with the name (F-174), so the word in the glossary
    // is no longer the only thing the table has about a fighting style.
    features.push({ name: own.name, ...(known ? { kind: 'feature' as const } : {}), from: 'вписано руками', facts: [], text: own.text });
  }

  return { powers, maneuvers, features };
}

export function buildDescriptions(
  sheets: Record<string, SheetSummary>,
  compendium: Compendium,
  summaries: Record<string, string> = {},
): Record<string, SheetDescriptions> {
  return Object.fromEntries(Object.entries(sheets)
    .map(([slug, sheet]) => [slug, describeSheet(sheet, compendium, summaries)]));
}
