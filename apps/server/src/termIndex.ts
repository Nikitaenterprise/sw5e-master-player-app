// Which terms the glossary editor shows, and their English names (F-033).
//
// The glossary file keys terms by slug ("skill.sleight-of-hand"), so the English name
// is not in it. It is rebuilt here from where the words come from: the five sheets and
// the books' full lists (the same sources F-025 translated). Every key already in the
// glossary is shown, and so is every term on the five sheets that has no word yet —
// those first, because they are the ones visible at the table.
import type { Compendium } from '@holotable/compendium';
import { termKey, type GlossaryRow, type SheetSummary, type TermKind } from '@holotable/protocol';
import { techniqueNames } from '../../../packages/engine/src/roles.js';
import { shipActionCards } from './roles.js';

const ABILITIES = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];

/**
 * The alignments a sheet from sw5e.com can carry (F-155): the builder's list, light to
 * dark. The books have no list of their own, so it is written down here.
 */
export const ALIGNMENTS = [
  'Lawful Light', 'Neutral Light', 'Chaotic Light', 'Lawful Balanced', 'Balanced Neutral', 'Chaotic Balanced',
  'Lawful Dark', 'Neutral Dark', 'Chaotic Dark',
] as const;

/** The compendium types whose names are features of a character (F-154). */
export const FEATURE_TYPES = ['feature', 'fighting-style', 'fighting-mastery', 'lightsaber-form', 'class-improvement'] as const;

/** Headings of a rule's text, or its bold run-in names, as the books list them. */
function fromRule(compendium: Compendium, key: string, pattern: RegExp, section?: string): string[] {
  let body = String(compendium.get('rule', key)?.['body'] ?? '');
  if (section !== undefined) {
    // Only the text under that heading, up to the next heading.
    const start = body.search(new RegExp(`^#+ ${section}\\s*$`, 'm'));
    body = start < 0 ? '' : body.slice(start);
    const lineEnd = body.indexOf('\n');
    const next = lineEnd < 0 ? -1 : body.slice(lineEnd).search(/^#+ /m);
    if (next >= 0) body = body.slice(0, lineEnd + next);
  }
  return [...body.matchAll(pattern)].map((m) => String(m[1]));
}

/** Every name the glossary can hold, with its English, and which of them the sheets show. */
export interface TermCatalog {
  english: Map<string, { kind: TermKind; english: string }>;
  onSheets: Set<string>;
}

export function buildTermCatalog(
  compendium: Compendium,
  sheets: Record<string, SheetSummary>,
  skills: readonly string[],
  /** What the party's ship shows (F-091): its size, weapons, the stations and what was taken there. */
  ship: { kind: TermKind; name: string }[] = [],
): TermCatalog {
  const english = new Map<string, { kind: TermKind; english: string }>();
  const onSheets = new Set<string>();
  const know = (kind: TermKind, name: string, sheet = false): void => {
    const clean = name.trim();
    if (clean === '') return;
    const key = termKey(kind, clean);
    // A name with no Latin letters is already in someone's own language: nothing to key it by.
    if (key === `${kind}.`) return;
    if (!english.has(key)) english.set(key, { kind, english: clean });
    if (sheet) onSheets.add(key);
  };

  // The books' full lists first.
  for (const a of ABILITIES) know('ability', a, true);
  for (const s of skills) know('skill', s, true);
  for (const c of fromRule(compendium, 'phb-appendix-a-conditions', /^#### (.+)$/gm)) know('condition', c);
  // Damage types are the bold run-ins of that one subsection; the chapter has others
  // (Squares, Speed, Corners… of the grid rules), and those are not damage (F-053).
  for (const d of fromRule(compendium, 'phb-combat', /\*\*\*([A-Z][a-z]+)\.\*\*\*/g, 'Damage Types')) know('damage', d);
  for (const p of compendium.all('weapon-property')) know('property', String(p.name));
  const byType: [TermKind, Parameters<Compendium['all']>[0]][] = [
    ['species', 'species'], ['class', 'class'], ['archetype', 'archetype'], ['power', 'power'],
    ['feat', 'feat'], ['background', 'background'], ['maneuver', 'maneuver'],
  ];
  for (const [kind, type] of byType) for (const doc of compendium.all(type)) know(kind, String(doc.name ?? ''));
  for (const doc of compendium.all('equipment')) know(doc['category'] === 'weapon' ? 'weapon' : 'item', String(doc.name));
  // Glossary level 2 (F-052): enhanced items and the bestiary.
  for (const doc of compendium.all('enhanced-item')) know('item', String(doc.name));
  for (const doc of compendium.all('monster')) know('monster', String(doc.name));
  // Features (F-154): of classes, archetypes, species; the background's own; fighting
  // styles, masteries, lightsaber forms and class improvements.
  for (const type of FEATURE_TYPES) for (const doc of compendium.all(type)) know('feature', String(doc.name ?? ''));
  for (const doc of compendium.all('background')) {
    const own = doc['feature'];
    if (typeof own === 'object' && own !== null && typeof (own as Record<string, unknown>)['name'] === 'string') {
      know('feature', String((own as Record<string, unknown>)['name']));
    }
  }
  // The rest of a sheet (F-155): every species' native language; the alignments of the
  // sw5e.com character builder; the weapon and armour proficiencies the classes give.
  for (const doc of compendium.all('species')) {
    for (const language of String(doc['nativeLanguage'] ?? '').split(',')) {
      if (/^[A-Z][A-Za-z'’ -]{1,30}$/.test(language.trim()) && !/ (via|based) /.test(language)) know('language', language.trim());
    }
  }
  for (const alignment of ALIGNMENTS) know('alignment', alignment);
  for (const doc of compendium.all('class')) {
    const given = doc['proficiencies'] as Record<string, unknown> | undefined;
    for (const field of ['weapons', 'armor']) {
      for (const part of String(given?.[field] ?? '').split(/,\s*|\s+and\s+/)) {
        const name = part.trim().replace(/^and\s+/, '');
        // Only the categories themselves; the long ones ("… that lack the auto property") are sentences.
        if (/^(all|simple|martial|light|medium|heavy) (blasters|vibroweapons|lightweapons|armor)$|^shields$/i.test(name)) {
          know('proficiency', name.charAt(0).toUpperCase() + name.slice(1));
        }
      }
    }
  }
  // Ships (F-091): the six stations, the sizes, the ship weapons, the ventures, the actions.
  for (const doc of compendium.all('starship-deployment')) know('deployment', String(doc.name));
  for (const doc of compendium.all('starship-base-size')) know('starship-size', String(doc.name));
  for (const doc of compendium.all('starship-equipment')) if (doc['category'] === 'weapon') know('starship-weapon', String(doc.name));
  for (const doc of compendium.all('starship-venture')) know('venture', String(doc.name));
  for (const station of compendium.all('starship-deployment')) for (const t of techniqueNames(compendium, String(station.name))) know('technique', t);
  for (const action of shipActionCards(compendium)) know('ship-action', action.name);

  // Then what the five sheets actually show.
  for (const s of Object.values(sheets)) {
    if (s.species !== null) know('species', s.species, true);
    for (const c of s.classes) {
      know('class', c.name, true);
      if (c.archetype !== undefined) know('archetype', c.archetype, true);
    }
    for (const a of s.attacks) {
      know('weapon', a.name, true);
      know('damage', a.damageType, true);
    }
    for (const m of s.maneuvers) know('maneuver', m.name, true);
    for (const c of s.details.casting) for (const p of [...c.powers, ...c.customPowers]) know('power', p, true);
    for (const f of s.details.feats) know('feat', f, true);
    if (s.details.background !== null) know('background', s.details.background, true);
    // Languages and alignment have no page in the reference, so they are not "from the
    // sheets" in the sense of F-049…F-051; the glossary still holds their words (F-155).
    for (const language of s.details.languages) know('language', language);
    if (s.details.alignment !== null) know('alignment', s.details.alignment);
  }

  for (const term of ship) know(term.kind, term.name, true);
  return { english, onSheets };
}

/** One row of the editor for a key: its kind, its English, whether a sheet shows it. */
export function rowOf(catalog: TermCatalog, key: string): GlossaryRow {
  const found = catalog.english.get(key);
  const kind = (found?.kind ?? key.split('.')[0]) as TermKind;
  // A key nobody can name any more (a typo, a removed item) still shows, by its slug.
  const name = found?.english ?? key.slice(key.indexOf('.') + 1).replace(/-/g, ' ');
  return { key, kind, english: name, onSheets: catalog.onSheets.has(key) };
}

/** The editor's list: every word already in the glossary, and every term the sheets show. */
export function buildTermIndex(
  compendium: Compendium,
  sheets: Record<string, SheetSummary>,
  skills: readonly string[],
  glossary: Record<string, string>,
  catalog: TermCatalog = buildTermCatalog(compendium, sheets, skills),
): GlossaryRow[] {
  const { onSheets } = catalog;
  const rows: GlossaryRow[] = [];
  const keys = new Set([...Object.keys(glossary), ...onSheets]);
  for (const key of keys) rows.push(rowOf(catalog, key));
  return rows.sort((a, b) => a.kind.localeCompare(b.kind) || a.english.localeCompare(b.english));
}

/** Catalog terms matching a search, for adding to the glossary (F-052). Untranslated first. */
export function searchCatalog(catalog: TermCatalog, q: string, glossary: Record<string, string>, limit = 60): GlossaryRow[] {
  const wanted = q.trim().toLowerCase();
  if (wanted.length < 2) return [];
  const rows: GlossaryRow[] = [];
  for (const [key, { english }] of catalog.english) {
    if (english.toLowerCase().includes(wanted) || (glossary[key] ?? '').toLowerCase().includes(wanted)) rows.push(rowOf(catalog, key));
  }
  return rows
    .sort((a, b) => Number(glossary[a.key] !== undefined) - Number(glossary[b.key] !== undefined) || a.english.localeCompare(b.english))
    .slice(0, limit);
}
