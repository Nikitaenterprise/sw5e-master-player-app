// The reference (F-049): search the compendium and present one document.
//
// Search works in English through the compendium's own index, and in Ukrainian
// through the glossary: a Ukrainian word is found among the glossary's words, its key
// names the English term, and the English term names the document. Conditions, skills
// and abilities are not documents of their own but sections of a rule chapter, so they
// come back as that chapter with an anchor to open at.
//
// A document is shown generically, whatever its type: short fields become facts, long
// ones the book's text, and named lists (species traits, monster behaviours) become
// sections. Nothing is translated here beyond the labels and the document's name; the
// rules text stays in English, as in the books.
import { normalizeName, type Compendium, type CompendiumDoc, type ContentType } from '@holotable/compendium';
import { FEATURE_TYPES } from './termIndex.js';
import { anchorOf, termKey, ATTITUDE_RULE, HELP_RULE, type GlossaryRow, type RefDoc, type RefHit, type TermKind } from '@holotable/protocol';
import { monsterLine } from './catalog.js';

export const TYPE_LABELS: Record<string, string> = {
  archetype: 'архетип', 'armor-property': 'властивість броні', background: 'передісторія', class: 'клас',
  'class-improvement': 'покращення класу', 'enhanced-item': 'покращений предмет', equipment: 'спорядження',
  feat: 'риса', feature: 'здібність', 'fighting-mastery': 'бойова майстерність', 'fighting-style': 'бойовий стиль',
  'lightsaber-form': 'форма світлового меча', maneuver: 'маневр', monster: 'істота', power: 'сила',
  'reference-table': 'таблиця', resource: 'ресурс', rule: 'правило', source: 'книга', species: 'вид',
  'starship-base-size': 'розмір корабля', 'starship-deployment': 'роль на кораблі',
  'starship-equipment': 'обладнання корабля', 'starship-modification': 'модифікація корабля',
  'starship-rule': 'правило кораблів', 'starship-venture': 'авантюра корабля', 'weapon-focus': 'фокус зброї',
  'weapon-property': 'властивість зброї', 'weapon-supremacy': 'перевага зброї',
};

/** Which document a glossary term points at. Terms that live inside a rule chapter carry it too. */
// A technique and a ship action have no document of their own: their link opens nothing.
const KIND_TO_DOC: Partial<Record<TermKind, { type: ContentType; rule?: string }>> = {
  property: { type: 'weapon-property' },
  species: { type: 'species' },
  class: { type: 'class' },
  archetype: { type: 'archetype' },
  power: { type: 'power' },
  feat: { type: 'feat' },
  background: { type: 'background' },
  maneuver: { type: 'maneuver' },
  weapon: { type: 'equipment' },
  condition: { type: 'rule', rule: 'phb-appendix-a-conditions' },
  skill: { type: 'rule', rule: 'phb-using-ability-scores' },
  ability: { type: 'rule', rule: 'phb-using-ability-scores' },
  damage: { type: 'rule', rule: 'phb-combat' },
  item: { type: 'enhanced-item' },
  monster: { type: 'monster' },
  deployment: { type: 'starship-deployment' },
  'starship-size': { type: 'starship-base-size' },
  'starship-weapon': { type: 'starship-equipment' },
  venture: { type: 'starship-venture' },
  feature: { type: 'feature' },
};

/** The glossary kind a document type is named under, for its Ukrainian name. */
const DOC_TO_KIND: Partial<Record<string, TermKind>> = {
  'weapon-property': 'property', species: 'species', class: 'class', archetype: 'archetype', power: 'power',
  feat: 'feat', background: 'background', maneuver: 'maneuver', equipment: 'weapon',
  'enhanced-item': 'item', monster: 'monster',
  feature: 'feature', 'fighting-style': 'feature', 'fighting-mastery': 'feature', 'lightsaber-form': 'feature', 'class-improvement': 'feature',
};

const MIN_QUERY = 2;
const LIMIT = 30;

function ukName(glossary: Record<string, string>, type: string, name: string, category?: unknown): string | undefined {
  // Equipment is a weapon or an item in the glossary, depending on what it is.
  const kind = type === 'equipment' && category !== undefined && category !== 'weapon' ? 'item' : DOC_TO_KIND[type];
  return kind === undefined ? undefined : glossary[termKey(kind, name)];
}

export function searchReference(
  compendium: Compendium,
  query: string,
  glossary: Record<string, string>,
  terms: GlossaryRow[],
  /** Only documents of this type — the GM looking for a creature to bring in (F-055). */
  only?: ContentType,
): RefHit[] {
  const q = normalizeName(query);
  if (q.length < MIN_QUERY) return [];
  const hits: RefHit[] = [];
  const seen = new Set<string>();
  const add = (hit: RefHit): void => {
    const id = `${hit.type}/${hit.key}#${hit.anchor ?? ''}`;
    if (seen.has(id) || hits.length >= LIMIT) return;
    seen.add(id);
    // A creature goes out with its numbers (F-171): the GM is choosing a fight, and the
    // name alone says nothing about what he is choosing.
    if (hit.type === 'monster') {
      const doc = compendium.get('monster', hit.key);
      const line = doc === undefined ? '' : monsterLine(doc);
      hits.push(line === '' ? hit : { ...hit, line });
      return;
    }
    hits.push(hit);
  };

  // Terms first, in either language: a word the table uses should land on its page.
  // With the whole compendium in Ukrainian (F-053) a short word sits inside many longer
  // names (the word for "wound" is inside the word for "grenade launcher"), so the name
  // itself comes first, then names that start with it, then names with a word that
  // starts with it, and only then the rest.
  const ranked: { row: GlossaryRow; rank: number }[] = [];
  for (const row of terms) {
    const uk = normalizeName(glossary[row.key] ?? '');
    const english = normalizeName(row.english);
    let rank: number;
    if (uk === q || english === q) rank = 0;
    else if (uk.startsWith(q) || english.startsWith(q)) rank = 1;
    else if (uk.split(/[\s(),/-]+/).some((word) => word.startsWith(q))) rank = 2;
    else if (uk.includes(q)) rank = 3;
    else continue;
    ranked.push({ row, rank });
  }
  ranked.sort((a, b) => a.rank - b.rank);
  for (const { row } of ranked) {
    if (hits.length >= LIMIT) break;
    const hit = resolveTerm(compendium, row.kind, row.english, glossary);
    if (hit !== null && (only === undefined || hit.type === only)) add(hit);
  }

  // Tables that live inside a rule chapter (F-184): found by their own heading, so
  // "cargo capacity" lands on the table itself and not on four modifications beside it.
  if (only === undefined || only === 'rule' || only === 'starship-rule') {
    const wanted = normalizeName(query);
    for (const table of tablesInRules(compendium)) {
      if (hits.length >= LIMIT) break;
      if (only !== undefined && table.type !== only) continue;
      if (!normalizeName(table.title).includes(wanted)) continue;
      add({
        type: table.type, key: table.key, name: table.title,
        typeLabel: 'таблиця', anchor: table.anchor,
      });
    }
  }

  for (const hit of compendium.search(query, { limit: LIMIT, ...(only === undefined ? {} : { type: only }) })) {
    const uk = ukName(glossary, hit.type, hit.name, compendium.get(hit.type, hit.key)?.['category']);
    add({ type: hit.type, key: hit.key, name: hit.name, typeLabel: TYPE_LABELS[hit.type] ?? hit.type, ...(uk === undefined ? {} : { uk }) });
  }
  return hits;
}

/**
 * Every table that stands INSIDE a rule page, by its own heading (F-184).
 *
 * Why this exists. The registry said three starship tables were "the only thing really
 * missing from the compendium" — Cargo Capacity, Equipment Cost, Equipment Workforce —
 * because the old API lists 33 reference tables and we hold 30. Checked against the
 * archive, all three of its records are EMPTY (`content: ""`), and all three tables are
 * already here, whole and with their numbers, inside `starship-rule/equipment`. So
 * nothing was missing. What was real is that the GM could not FIND them: searching
 * "cargo capacity" gave four modifications and the wrong table (Suite Capacity), because
 * the index reads a document's first few thousand characters and that table stands deep
 * inside a long chapter.
 *
 * A table is recognised by what it IS, not by a list of names: a heading with a Markdown
 * table right under it. That finds 195 of them, the three above among them, and invents
 * none — the same honesty the glossary follows when it refuses to guess (F-052).
 */
export interface RuleTable { type: ContentType; key: string; title: string; anchor: string }

/** Which documents can hold a table inside themselves: the long rule chapters. */
const TABLE_HOLDERS: ContentType[] = ['rule', 'starship-rule'];

const TABLES = new Map<Compendium, RuleTable[]>();

export function tablesInRules(compendium: Compendium): RuleTable[] {
  const known = TABLES.get(compendium);
  if (known !== undefined) return known;
  const out: RuleTable[] = [];
  const seen = new Set<string>();
  for (const type of TABLE_HOLDERS) {
    for (const doc of compendium.all(type)) {
      const lines = String(doc['body'] ?? '').replace(/\r\n/g, '\n').split('\n');
      for (let i = 0; i < lines.length; i += 1) {
        const heading = /^#{1,6}\s+(.+?)\s*$/.exec((lines[i] ?? '').trim());
        const title = heading?.[1];
        if (title === undefined) continue;
        // A blank line or two may stand between the heading and its table; more than that
        // and the table belongs to the text below, not to this heading.
        for (let j = i + 1; j < Math.min(i + 4, lines.length); j += 1) {
          const next = (lines[j] ?? '').trim();
          if (next === '') continue;
          if (next.startsWith('|')) {
            const anchor = anchorOf(title);
            const id = `${type}/${doc.key}#${anchor}`;
            if (!seen.has(id)) {
              seen.add(id);
              out.push({ type, key: doc.key, title, anchor });
            }
          }
          break;
        }
      }
    }
  }
  TABLES.set(compendium, out);
  return out;
}

/**
 * The page a term opens (F-050): its own document, or the rule section it lives in —
 * conditions, skills, abilities and damage types are sections of rule chapters, and
 * a thing with no page of its own (Unarmed Strike) opens where the rules talk about it.
 */
export function resolveTerm(
  compendium: Compendium,
  kind: TermKind,
  english: string,
  glossary: Record<string, string>,
): RefHit | null {
  const name = english.trim();
  // A player may type a condition in Ukrainian. The glossary knows the word:
  // its key's slug is the English term's anchor and, for documents, usually its key.
  let slug: string | null = null;
  if (!/[a-z]/i.test(name)) {
    const wanted = normalizeName(name);
    const key = Object.keys(glossary).find((k) => k.startsWith(`${kind}.`) && normalizeName(glossary[k] ?? '') === wanted);
    if (key !== undefined) slug = key.slice(kind.length + 1);
  }
  const uk = slug === null ? glossary[termKey(kind, name)] : name;
  const named = uk === undefined ? {} : { uk };
  const target = KIND_TO_DOC[kind];
  if (target === undefined) return null;
  if (target.rule !== undefined) {
    const rule = compendium.get('rule', target.rule);
    if (rule === undefined) return null;
    return { type: 'rule', key: rule.key, name, typeLabel: kindLabel(kind), anchor: slug ?? anchorOf(name), ...named };
  }
  // An item is an enhanced item or a plain piece of equipment.
  const doc = kind === 'feature'
    ? featureDoc(compendium, slug, name)
    : compendium.get(target.type, slug ?? name) ?? (kind === 'item' ? compendium.get('equipment', slug ?? name) : undefined);
  if (doc !== undefined) return { type: doc.type, key: doc.key, name: doc.name, typeLabel: TYPE_LABELS[doc.type] ?? doc.type, ...named };
  const section = ruleSection(compendium, name);
  if (section === null) return null;
  return { type: 'rule', key: section.key, name, typeLabel: 'правило', anchor: section.anchor, ...named };
}

/** Heading or bold run-in at the start of a rules line: its text. */
const SECTION = /^(?:#{1,6}\s+(.+)|\*{2,3}([^*]+?)\.?\*{2,3})/;

/**
 * The rule section about a name that has no document of its own: a heading or a bold
 * run-in that starts with it. Core rules (phb-*) are tried first.
 */
export function ruleSection(compendium: Compendium, english: string): { key: string; anchor: string } | null {
  const wanted = english.toLowerCase();
  const rules = [...compendium.all('rule')].sort((a, b) => Number(!a.key.startsWith('phb-')) - Number(!b.key.startsWith('phb-')));
  for (const rule of rules) {
    for (const line of String(rule['body'] ?? '').split('\n')) {
      const m = SECTION.exec(line.trim());
      const title = (m?.[1] ?? m?.[2])?.trim();
      if (title !== undefined && title.toLowerCase().startsWith(wanted)) return { key: rule.key, anchor: anchorOf(title) };
    }
  }
  return null;
}

/**
 * A feature's document (F-154). Their keys carry where they come from
 * ("species-tusken-tusken-weaponry"), so a glossary slug does not find them; the name does.
 * A fighting style, a mastery or a lightsaber form is looked for under its own type.
 */
function featureDoc(compendium: Compendium, slug: string | null, name: string): CompendiumDoc | undefined {
  let english = name;
  if (slug !== null) {
    let names = FEATURE_NAMES.get(compendium);
    if (names === undefined) {
      names = new Map();
      for (const type of FEATURE_TYPES) for (const doc of compendium.all(type)) names.set(termKey('feature', String(doc.name)).slice('feature.'.length), String(doc.name));
      FEATURE_NAMES.set(compendium, names);
    }
    english = names.get(slug) ?? name;
  }
  for (const type of FEATURE_TYPES) {
    const doc = compendium.get(type, english);
    if (doc !== undefined) return doc;
  }
  return undefined;
}
const FEATURE_NAMES = new WeakMap<Compendium, Map<string, string>>();

function kindLabel(kind: TermKind): string {
  return ({ condition: 'умова', skill: 'навичка', ability: 'характеристика', damage: 'тип шкоди' } as Record<string, string>)[kind] ?? 'правило';
}

const FACT_LABELS: Record<string, string> = {
  level: 'рівень', powerType: 'вид сили', forceAlignment: 'бік Сили', castingTime: 'час', range: 'дальність',
  duration: 'тривалість', concentration: 'концентрація', prerequisite: 'передумова', category: 'категорія',
  costInCredits: 'ціна, кредити', weight: 'вага', properties: 'властивості', weaponClassification: 'клас зброї',
  damage: 'шкода', stealthDisadvantage: 'перешкода скритності', armorClassification: 'клас броні', armorClass: 'КБ',
  itemType: 'тип предмета', rarity: 'рідкісність', requiresAttunement: 'потребує налаштування', subtype: 'підтип',
  abilityScoreIncreases: 'приріст характеристик', maneuverType: 'тип маневру', superiorityDice: 'кубиків суперіориті',
  improves: 'покращує', size: 'розмір', homeworld: 'рідний світ', nativeLanguage: 'рідна мова',
  primaryAbility: 'головна характеристика', className: 'клас', grantedByName: 'дає', alignment: 'світогляд',
  challengeRating: 'небезпека', experiencePoints: 'досвід', types: 'тип', languages: 'мови', skills: 'навички',
  senses: 'чуття', savingThrows: 'сейви', benefits: 'переваги', skillProficiencies: 'навички',
  languageProficiencies: 'мови', toolProficiencies: 'інструменти', ruleType: 'тип правила', casterType: 'кастер',
  additionalWeaponClassifications: 'ще класи зброї', role: 'роль', armor: 'броня', hitPoints: 'ХП', speed: 'швидкість',
  multiclassProficiencies: 'володіння при мультикласі', startingWealth: 'стартові гроші',
  lore: 'історія', flavorText: 'опис', sectionText: 'текст', summary: 'коротко',
  archetypeIntroduction: 'про архетипи', creatingCharacter: 'створення персонажа', quickBuild: 'швидке створення',
  startingEquipment: 'стартове спорядження', suggestedCharacteristics: 'риси характеру',
};

/** Long text fields, in the order they read best. */
const TEXT_FIELDS = [
  'description', 'body', 'summary', 'lore', 'flavorText', 'sectionText', 'archetypeIntroduction',
  'creatingCharacter', 'quickBuild', 'startingEquipment', 'suggestedCharacteristics',
];

/** Bookkeeping, or structures the generic view cannot do justice to. */
const SKIP = new Set([
  'key', 'name', 'type', 'sourceKey', 'contentSet', 'imageUrls', 'order', 'readingGroup', 'chapterNumber',
  'abilityScoreIncreaseOptions', 'halfHumanTraits', 'physique', 'appearance', 'progression', 'proficiencies',
  'rankProgression', 'casterRatio', 'variant', 'grantedBy', 'abilities',
]);

const LONG = 160;

function scalarText(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() === '' ? null : value.trim();
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'так' : 'ні';
  return null;
}

/** An object as one line: its own text if it has one, else its short values. */
function objectText(value: Record<string, unknown>): string | null {
  const own = scalarText(value['text']);
  if (own !== null) return own;
  // Weapon damage: { numberOfDice, dieFaces, type } reads as the book writes it, "1d6 energy".
  if (typeof value['numberOfDice'] === 'number' && typeof value['dieFaces'] === 'number') {
    return `${value['numberOfDice']}d${value['dieFaces']}${typeof value['type'] === 'string' ? ` ${value['type']}` : ''}`;
  }
  const parts = Object.entries(value)
    .map(([k, v]) => [k, scalarText(v)] as const)
    .filter((e): e is readonly [string, string] => e[1] !== null)
    .map(([k, v]) => `${k} ${v}`);
  return parts.length === 0 ? null : parts.join(', ');
}

export function presentDoc(doc: CompendiumDoc, glossary: Record<string, string>, compendium?: Compendium): RefDoc {
  const facts: RefDoc['facts'] = [];
  const sections: RefDoc['sections'] = [];
  const texts = new Map<string, string>();

  for (const [field, value] of Object.entries(doc)) {
    if (SKIP.has(field)) continue;
    const label = FACT_LABELS[field] ?? field;
    const scalar = scalarText(value);
    if (scalar !== null) {
      if (TEXT_FIELDS.includes(field) || scalar.length > LONG) texts.set(field, scalar);
      else facts.push({ label, value: scalar });
      continue;
    }
    if (Array.isArray(value)) {
      if (value.every((v) => typeof v === 'string' || typeof v === 'number')) {
        if (value.length === 0) continue;
        // A weapon's properties each lead to their own page (F-050): "reload 16" → Reload.
        if (field === 'properties') {
          const links = value.map(String).map((text) => {
            const prop = compendium?.get('weapon-property', /^([a-z][a-z -]*?)(?:\s+[\d(].*)?$/i.exec(text.trim())?.[1] ?? text);
            return prop === undefined ? { text } : { text, kind: 'property' as const, english: prop.name };
          });
          facts.push({ label, value: value.join(', '), links });
          continue;
        }
        facts.push({ label, value: value.join(', ') });
        continue;
      }
      const named = value.filter((v): v is Record<string, unknown> => typeof v === 'object' && v !== null);
      if (named.every((v) => typeof v['name'] === 'string' && typeof v['description'] === 'string')) {
        for (const v of named) sections.push({ title: String(v['name']), text: String(v['description']) });
      } else {
        const lines = named.map((v) => objectText(v)).filter((t): t is string => t !== null).map((t) => `- ${t}`);
        if (lines.length > 0) sections.push({ title: label, text: lines.join('\n') });
      }
      continue;
    }
    if (typeof value === 'object' && value !== null) {
      const o = value as Record<string, unknown>;
      if (typeof o['name'] === 'string' && typeof o['description'] === 'string') {
        sections.push({ title: String(o['name']), text: String(o['description']) });
        continue;
      }
      const line = objectText(o);
      if (line !== null) facts.push({ label, value: line });
    }
  }

  const ordered = [...TEXT_FIELDS.filter((f) => texts.has(f)), ...[...texts.keys()].filter((f) => !TEXT_FIELDS.includes(f))];
  const main = ordered.map((f) => ({ ...(f === 'description' || f === 'body' ? {} : { title: FACT_LABELS[f] ?? f }), text: texts.get(f) as string }));

  const uk = ukName(glossary, doc.type, doc.name, doc['category']);
  return {
    type: doc.type,
    key: doc.key,
    name: doc.name,
    ...(uk === undefined ? {} : { uk }),
    typeLabel: TYPE_LABELS[doc.type] ?? doc.type,
    facts,
    sections: [...main, ...sections],
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Briefs (F-051): a few lines from the book, shown on hover without leaving the page.
// ─────────────────────────────────────────────────────────────────────────────

const BRIEF_MAX = 420;

/** Markdown down to plain text: no emphasis marks, no heading hashes, lists as lines. */
export function plain(markdown: string): string {
  return markdown
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*{1,3}([^*]+)\*{1,3}/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/^\s*[-*•]\s+/gm, '• ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

/** At most BRIEF_MAX characters, cut at a sentence end when there is one. */
export function shorten(text: string, max = BRIEF_MAX): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\n'));
  return `${end > max / 3 ? cut.slice(0, end + 1) : cut.trimEnd()} …`;
}

/**
 * The text of one section of a rule: under a heading, or the paragraph of a bold run-in.
 *
 * `want: 'table'` is for F-184. One chapter really does carry the SAME heading twice —
 * "Champion Superiority" stands once as prose and once over its table — and both give the
 * same anchor, so asking by anchor alone opened the prose and the table was unreachable.
 * With it, the section that actually holds a table wins; everything else is unchanged.
 */
export function sectionText(body: string, anchor: string, want?: 'table'): string | null {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const found: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = (lines[i] ?? '').trim();
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading !== null && anchorOf(heading[2] ?? '') === anchor) {
      const level = heading[1]?.length ?? 1;
      const out: string[] = [];
      for (let j = i + 1; j < lines.length; j += 1) {
        const next = /^(#{1,6})\s/.exec((lines[j] ?? '').trim());
        if (next !== null && (next[1]?.length ?? 6) <= level) break;
        out.push(lines[j] ?? '');
      }
      const text = out.join('\n').trim();
      if (want !== 'table') return text;
      found.push(text);
      continue;
    }
    const runIn = /^\*{2,3}([^*]+?)\.?\*{2,3}\s*(.*)$/.exec(line);
    if (runIn !== null && anchorOf(runIn[1] ?? '') === anchor) {
      const text = (runIn[2] ?? '').trim();
      if (want !== 'table') return text;
      found.push(text);
    }
  }
  if (found.length === 0) return null;
  // The one with a table in it; if none has one, the first, as before.
  return found.find((text) => text.split('\n').some((l) => l.trim().startsWith('|'))) ?? found[0] ?? null;
}

/** What the book says about a term, in a few lines; null when there is nothing to say. */
export function brief(compendium: Compendium, kind: TermKind, english: string, glossary: Record<string, string>): string | null {
  // A weapon: its properties, each with what it does — the bilingual property hint of the plan.
  const weapon = kind === 'weapon' ? compendium.get('equipment', english) : undefined;
  if (weapon !== undefined) {
    const props = (weapon['properties'] as string[] | undefined) ?? [];
    const lines = props.map((raw) => {
      const m = /^([a-z][a-z -]*?)(\s+[\d(].*)?$/i.exec(raw.trim());
      const prop = compendium.get('weapon-property', m?.[1] ?? raw);
      if (prop === undefined) return raw;
      const uk = glossary[termKey('property', prop.name)];
      const label = uk === undefined ? raw : `${uk} (${m?.[1] ?? raw})${m?.[2] ?? ''}`;
      return `${label}: ${shorten(plain(String(prop['description'] ?? '')), 160)}`;
    });
    return lines.length === 0 ? null : lines.join('\n');
  }
  const hit = resolveTerm(compendium, kind, english, glossary);
  if (hit === null) return null;
  const doc = compendium.all(hit.type as ContentType).find((d) => d.key === hit.key);
  if (doc === undefined) return null;
  const text = hit.anchor !== undefined
    ? sectionText(String(doc['body'] ?? ''), hit.anchor)
    : String(doc['description'] ?? doc['body'] ?? doc['lore'] ?? '');
  return text === null || text.trim() === '' ? null : shorten(plain(text));
}

/** Briefs for every term the screens can show, keyed like the glossary. Computed once. */
export function buildBriefs(compendium: Compendium, terms: GlossaryRow[], glossary: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of terms) {
    // Players type conditions freely, and weapon properties appear wherever weapons do,
    // so every condition and property gets one, not only those on the five sheets.
    if (!row.onSheets && row.kind !== 'condition' && row.kind !== 'property') continue;
    const text = brief(compendium, row.kind, row.english, glossary);
    if (text !== null) out[row.key] = text;
  }
  return out;
}

/**
 * The book's own sentence about an NPC's attitude (F-085), from the social interaction
 * section. Read rather than written out here, so the wording stays the book's.
 */
export function attitudeSentence(compendium: Compendium): string | null {
  const body = String(compendium.get('rule', ATTITUDE_RULE.key)?.['body'] ?? '');
  const section = sectionText(body, ATTITUDE_RULE.anchor);
  if (section === null) return null;
  const paragraph = section.split('\n').map((line) => line.trim())
    .find((line) => /attitude toward you/i.test(line));
  return paragraph === undefined ? null : paragraph;
}

/**
 * The book's own sentence about helping another character with a check (F-173), from the
 * Working Together section. Read, not written out here: the player asks "can I help?",
 * and the answer has to be the book's, not ours.
 */
export function helpSentence(compendium: Compendium): string | null {
  const body = String(compendium.get('rule', HELP_RULE.key)?.['body'] ?? '');
  const section = sectionText(body, HELP_RULE.anchor);
  if (section === null) return null;
  const paragraph = section.split('\n').map((line) => line.trim())
    .find((line) => /can only provide help/i.test(line));
  return paragraph === undefined ? null : paragraph;
}

/**
 * The book's exhaustion table, level by level (F-056): index 0 is level 1. Read from the
 * conditions chapter, so a change in the books carries straight through.
 */
export function exhaustionTable(compendium: Compendium): string[] {
  const body = String(compendium.get('rule', 'phb-appendix-a-conditions')?.['body'] ?? '');
  const section = sectionText(body, 'exhaustion-level') ?? '';
  const out: string[] = [];
  for (const line of section.split('\n')) {
    const m = /^\|\s*(\d+)\s*\|\s*(.+?)\s*\|\s*$/.exec(line.trim());
    if (m !== null) out[Number(m[1]) - 1] = String(m[2]);
  }
  return out.filter((e) => e !== undefined);
}
