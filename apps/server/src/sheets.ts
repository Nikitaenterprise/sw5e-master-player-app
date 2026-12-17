// Computed sheets, boiled down to what a GM card needs.
//
// The engine produces far more than fits on a card, and the GM does not need all of it
// at a glance: at the table the questions are "how much can he take", "what does he roll
// to hit", "what is his save", "what has he still got left". So this module computes the
// full sheet and keeps those answers.
//
// Nothing here is stored (ADR 0003). The sheets are computed when the server starts and
// sent to each client on connect, so a change to the engine shows up on the next restart
// without touching a single file in state/.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import { effectsAfter, usedOf, itemKey, SLOTS, featuresBackAfter, type CharacterProfile, type CharacterState, type CompanionPrint, type CompanionSummary, type HitDiceUsed, type HolotableEffect, type EquipmentRow, type ItemAbility, type LimitedFeature, type SheetSummary, type SlotRow, type TurnAction } from '@holotable/protocol';
import { loadCompendium as loadFresh, type Compendium } from '@holotable/compendium';

// One compendium per root: a card is now recomputed whenever effects change (F-065),
// and reading the archive again for each would cost a tenth of a second every time.
const compendiums = new Map<string, Compendium>();
function loadCompendium(options: { root: string }): Compendium {
  const known = compendiums.get(options.root);
  if (known !== undefined) return known;
  const fresh = loadFresh(options);
  compendiums.set(options.root, fresh);
  return fresh;
}
// The engine and the schema are plain source folders, not workspace packages, so they
// are imported by path. Giving them a package.json would mean a new link in
// node_modules, which means the owner has to run ВСТАНОВИТИ.bat again before the app
// starts — and "double-click to run" is a hard requirement, not a nicety.
import { choiceGaps, nextLevel, companionLevelPlan, computeCompanion, computeSheet, computeHandEdits, explainSheet, featureEffects, limitFromTable, limitFromText, listFeats, restPlan, restTraits, type FeatureLimit, type RawCompanion, type RestPlan, type RestKind } from '../../../packages/engine/src/index.js';
import type { RawCharacter } from '../../../packages/schema/src/rawCharacter.js';

const signedText = (n: number): string => (n >= 0 ? `+${n}` : String(n));

const ABILITIES = [
  'Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma',
] as const;

/** Reads every source export and computes a card for each — with its active effects (F-065). */
export function computeSummaries(
  root: string,
  charactersDir: string,
  effectsOf: (slug: string) => HolotableEffect[] = () => [],
  slotOf: (itemName: string) => string | undefined = () => undefined,
  wornOf: (slug: string) => Record<string, number> = () => ({}),
): Record<string, SheetSummary> {
  // Looked up by names screens send: no prototype, so "__proto__" finds nothing (F-070).
  const summaries: Record<string, SheetSummary> = Object.create(null) as Record<string, SheetSummary>;
  if (!existsSync(charactersDir)) return summaries;
  for (const file of readdirSync(charactersDir).filter((f) => f.endsWith('.json'))) {
    const slug = basename(file, '.json');
    summaries[slug] = computeSummary(root, charactersDir, slug, effectsOf(slug), slotOf, wornOf(slug));
  }
  return summaries;
}

/** One character's card, computed again — when the effects on them change (F-065). */
export function computeSummary(
  root: string,
  charactersDir: string,
  slug: string,
  effects: HolotableEffect[] = [],
  slotOf: (itemName: string) => string | undefined = () => undefined,
  worn: Record<string, number> = {},
): SheetSummary {
  const compendium = loadCompendium({ root });
  const file = JSON.parse(readFileSync(join(charactersDir, `${slug}.json`), 'utf8')) as RawCharacter;
  // What the table put on or took off since the sheet was written (F-176). The file is
  // not touched: the change lives in the log, and the armour class is computed from both.
  const raw = applyWorn(file, worn);
  return summarize(slug, computeSheet(raw, compendium, effects), raw, compendium, slotOf);
}

/**
 * The character's own export with what the table is wearing right now (F-176).
 *
 * sw5e.com's `equipped` is where the evening starts; every putting on and taking off
 * since then is an event in the log, so the sheet is computed from the file plus those
 * events — and nothing about it is ever written back into the file (ADR 0003).
 */
export function applyWorn(raw: RawCharacter, worn: Record<string, number>): RawCharacter {
  if (Object.keys(worn).length === 0) return raw;
  const now = (item: { name: string; equipped?: boolean }): boolean => {
    const changed = worn[itemKey(item.name)];
    return changed === undefined ? item.equipped === true : changed > 0;
  };
  return {
    ...raw,
    ...(raw.equipment === undefined ? {} : { equipment: raw.equipment.map((e) => ({ ...e, equipped: now(e) })) }),
    ...(raw.customEquipment === undefined ? {} : { customEquipment: raw.customEquipment.map((e) => ({ ...e, equipped: now(e) })) }),
  };
}

const PERIOD_GROUP: Record<string, TurnAction['group']> = { action: 'action', bonusAction: 'bonus', reaction: 'reaction' };
const POINTS = (n: number, kind: 'force' | 'tech'): string =>
  `${n} ${n === 1 ? 'поінт' : n < 5 ? 'поінти' : 'поінтів'} ${kind === 'force' ? 'Сили' : 'техніки'}`;

/**
 * What a character can do on a turn (F-107), each thing in the group of the action it
 * takes — read from the book, never guessed. A power: its casting time, and the cost the
 * rules give ("casting a power at a given level costs that level + 1 points", at-will
 * ones nothing). A maneuver: what its own text says it takes. A weapon: an action, and
 * red when the character is not proficient or falls short of its Strength or Dexterity
 * number ("you have disadvantage on attack rolls unless you meet the requirement").
 */
/**
 * The features of this character whose uses the books count (F-174).
 *
 * Two sources, and both are the book's: a feature that gives an effect carries the book's
 * own sentence already (F-069), and the sheet's own written features carry sw5e.com's
 * text. A feature whose text declares no limit gets no counter — only a text to read.
 */
function limitedFeaturesOf(
  sheet: ReturnType<typeof computeSheet>,
  raw: RawCharacter,
  compendium: Compendium,
  effects: ReturnType<typeof featureEffects>,
): LimitedFeature[] {
  const out: LimitedFeature[] = [];
  const level = sheet.level;
  const add = (name: string, from: string, text: string, limit: FeatureLimit | null): void => {
    if (limit === null || out.some((f) => f.name === name)) return;
    out.push({ name, from, total: limit.total, recharge: limit.recharge, text });
  };
  for (const effect of effects) {
    // The class table first (rage is counted there), then the feature's own words.
    add(effect.feature, effect.from, effect.sentence,
      limitFromTable(sheet, compendium, effect.feature) ?? limitFromText(effect.sentence, level));
  }
  for (const own of raw.customFeatures ?? []) {
    const name = own.name.trim();
    add(name, 'лист персонажа', own.content.trim(),
      limitFromTable(sheet, compendium, name) ?? limitFromText(own.content, level));
  }
  return out;
}

function turnActionsOf(
  sheet: ReturnType<typeof computeSheet>,
  why: ReturnType<typeof explainSheet>,
  compendium: Compendium,
): TurnAction[] {
  const out: TurnAction[] = [];
  sheet.weapons.forEach((w, i) => {
    const problems: string[] = [];
    if ((why.attacks[i]?.notes ?? []).some((n) => n.includes('без володіння'))) problems.push('не володієш цією зброєю');
    for (const prop of w.properties) {
      const need = /^(strength|dexterity) (\d+)$/i.exec(prop.trim());
      if (need === null) continue;
      const ability = need[1]?.toLowerCase() === 'strength' ? 'Strength' : 'Dexterity';
      const score = sheet.abilities[ability].score;
      const wanted = Number(need[2]);
      if (score < wanted) problems.push(`потрібна ${ability === 'Strength' ? 'Сила' : 'Спритність'} ${wanted} (у тебе ${score}): атака з недоліком`);
    }
    out.push({
      kind: 'weapon', name: w.name, group: 'action', attack: i,
      detail: `d20 · шкода ${w.damage.replace(/\s*[+-]\s*\d+\s*$/, '')} ${w.damageType}`,
      ...(problems.length === 0 ? {} : { problem: problems.join('; ') }),
    });
  });
  for (const c of sheet.casting) {
    const dc = String(c.saveDC.light ?? c.saveDC.universal ?? '');
    for (const powerName of [...c.powersOnSheet, ...c.customPowers]) {
      const doc = compendium.all('power').find((d) => String(d['name']).toLowerCase() === powerName.toLowerCase());
      if (doc === undefined) {
        out.push({ kind: 'power', name: powerName, group: 'other', detail: 'власна сила — у довіднику її немає' });
        continue;
      }
      const level = typeof doc['level'] === 'number' ? doc['level'] : 0;
      const period = (doc['castingTime'] as { period?: string } | undefined)?.period ?? '';
      out.push({
        kind: 'power', name: powerName, group: PERIOD_GROUP[period] ?? 'other',
        detail: `${level === 0 ? 'за бажанням, 0 поінтів' : POINTS(level + 1, c.kind)} · рівень ${level}${dc === '' ? '' : ` · DC ${dc}`}`,
        // The price in numbers, so one press can pay it (F-182). The books: a power of
        // level N costs N + 1 points, and an at-will power costs nothing.
        cost: { pool: c.kind, points: level === 0 ? 0 : level + 1 },
      });
    }
  }
  for (const s of sheet.superiority) {
    for (const m of s.maneuversOnSheet) {
      const text = String(compendium.all('maneuver').find((d) => String(d['name']).toLowerCase() === m.name.toLowerCase())?.['description'] ?? '');
      const group: TurnAction['group'] = /\breaction\b/i.test(text) ? 'reaction' : /bonus action/i.test(text) ? 'bonus' : /\b(use|as) (your|an) action\b/i.test(text) ? 'action' : 'other';
      const dc = m.maneuverType === null ? null : s.abilities[m.maneuverType].saveDC;
      out.push({
        kind: 'maneuver', name: m.name, group,
        detail: `${m.diceCost === 0 ? 'без кубика' : `${m.diceCost} ${m.diceCost === 1 ? 'кубик' : 'кубики'} переваги`}${dc === null ? '' : ` · DC ${dc}`}`,
        cost: { pool: 'superiority', points: m.diceCost },
      });
    }
  }
  return out;
}

/** The sheet's things: book equipment and the player's own items, with how many (F-104). */
/**
 * Which categories of the archive are worn, and which are consumed by using them (F-176).
 *
 * Read from the book's own word for the thing: "armor", "clothing", "lifeSupport" (the
 * suits), "weaponOrArmorAccessory" (a power belt, shock gloves) and "weapon" are put on
 * or taken in hand; spice and drink are consumed. Everything else — a backpack, a
 * datapad, a kit, a gaming set — is simply carried, and gets no button at all, because
 * "use the backpack" is the question the owner asked and the app had no answer to.
 */
const WORN_CATEGORIES = new Set(['armor', 'clothing', 'lifeSupport', 'weaponOrArmorAccessory']);
const HELD_CATEGORIES = new Set(['weapon']);
const USED_UP_CATEGORIES = new Set(['spice', 'alcoholicBeverage']);

/** What the book calls this thing, when the archive knows it at all. */
function categoryOf(compendium: Compendium, name: string): string | null {
  const doc = compendium.get('equipment', name) ?? compendium.get('enhanced-item', name);
  const category = doc?.['category'];
  return typeof category === 'string' ? category : null;
}

function equipmentOf(
  raw: RawCharacter,
  compendium: Compendium,
  slotOf: (itemName: string) => string | undefined,
): EquipmentRow[] {
  const amount = (q: unknown): number => {
    const n = typeof q === 'number' ? q : Number(q);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 1;
  };
  /**
   * What can be done with one thing. A slot declared for it (F-148) settles it on its
   * own: a thing with a place to go is a thing that is worn.
   */
  const ability = (name: string, ownCategory?: string): { kind?: ItemAbility; slot?: string } => {
    const slot = slotOf(name);
    const known = categoryOf(compendium, name);
    const category = ((ownCategory ?? '').trim() === '' ? known ?? '' : (ownCategory ?? '')).trim();
    const word = category.toLowerCase();
    const inHand = slot === 'right-hand' || slot === 'left-hand';
    if (slot !== undefined) return { kind: inHand ? 'hold' : 'wear', slot };
    // Which hand a blaster is in is not the app's to decide (F-148), so a weapon is held
    // without a slot until the item itself declares one.
    if (HELD_CATEGORIES.has(category) || word === 'weapon') return { kind: 'hold' };
    if (WORN_CATEGORIES.has(category) || word === 'armor' || word === 'clothing') {
      // Armour the book knows goes on the body; for the rest the sheet does not say where.
      return word === 'armor' ? { kind: 'wear', slot: 'body' } : { kind: 'wear' };
    }
    if (USED_UP_CATEGORIES.has(category)) return { kind: 'use' };
    // A thing neither the archive nor the sheet has a word for keeps the button it
    // always had (F-104): a thing typed in by hand is whatever the owner meant by it, and
    // sw5e.com's own word for those is "Gear", which says nothing either way. The app
    // takes a press away only from things the BOOK describes — a backpack, a datapad.
    if (category === '' || word === 'gear') return {};
    return { kind: 'none' };
  };
  return [
    ...(raw.equipment ?? []).map((e) => ({
      name: e.name,
      quantity: amount(e.quantity),
      ...(e.equipped === true ? { equipped: true } : {}),
      ...ability(e.name),
    })),
    ...(raw.customEquipment ?? []).map((e) => ({
      name: e.name,
      quantity: amount(e.quantity),
      ...(e.equipped === true ? { equipped: true } : {}),
      // sw5e.com writes the category of a hand-made item itself ("Armor" for the uniform).
      ...ability(e.name, String(e.equipmentCategory ?? '')),
    })),
  ];
}

/**
 * What is worn and held, slot by slot (F-148). Only equipped things take a slot, and
 * only the slot the item itself declares — the app does not decide for the player which
 * hand a blaster is in. The one thing it reads by itself is armour: the book already
 * calls it armour, and armour goes on the body.
 *
 * Two things in one slot are shown as a conflict, not silently sorted out: the table
 * decides what is really in that hand, and then says so in the item.
 */
export function slotsOf(
  raw: RawCharacter,
  compendium: Compendium,
  slotOf: (itemName: string) => string | undefined,
): SlotRow[] {
  const taken = new Map<string, string[]>();
  const put = (slot: string, name: string): void => {
    taken.set(slot, [...(taken.get(slot) ?? []), name.trim()]);
  };
  const isArmor = (name: string): boolean => {
    const doc = compendium.get('equipment', name) ?? compendium.get('enhanced-item', name);
    return doc !== undefined && String(doc['category']) === 'armor';
  };
  for (const item of raw.equipment ?? []) {
    if (item.equipped !== true) continue;
    const declared = slotOf(item.name);
    if (declared !== undefined) put(declared, item.name);
    else if (isArmor(item.name)) put('body', item.name);
  }
  for (const item of raw.customEquipment ?? []) {
    if (item.equipped !== true) continue;
    const declared = slotOf(item.name);
    if (declared !== undefined) put(declared, item.name);
    else if (String(item.equipmentCategory ?? '') === 'Armor') put('body', item.name);
  }
  return SLOTS
    .filter((slot) => (taken.get(slot.key) ?? []).length > 0)
    .map((slot) => ({
      slot: slot.key,
      uk: slot.uk,
      items: taken.get(slot.key) as string[],
      conflict: (taken.get(slot.key) as string[]).length > 1,
    }));
}

function summarize(
  slug: string,
  sheet: ReturnType<typeof computeSheet>,
  raw: RawCharacter,
  compendium: Compendium,
  slotOf: (itemName: string) => string | undefined = () => undefined,
): SheetSummary {
  const features = featureEffects(sheet, compendium);
  const limited = limitedFeaturesOf(sheet, raw, compendium, features);
  const abilityModifiers: Record<string, number> = {};
  const savingThrows: Record<string, number> = {};
  for (const ability of ABILITIES) {
    abilityModifiers[ability] = sheet.abilities[ability].modifier;
    savingThrows[ability] = sheet.savingThrows[ability].modifier;
  }

  const classLine = sheet.classes
    .map((c) => `${c.name} ${c.levels}${c.archetype === undefined ? '' : ` · ${c.archetype}`}`)
    .join(' / ');
  const species = typeof raw.species?.name === 'string' ? raw.species.name : null;

  const force = sheet.casting.find((c) => c.kind === 'force');
  const tech = sheet.casting.find((c) => c.kind === 'tech');
  const superiority = sheet.superiority[0];

  const maneuvers = (superiority?.maneuversOnSheet ?? []).map((m) => ({
    name: m.name,
    cost: m.diceCost,
    saveDC: m.maneuverType === null ? null : superiority?.abilities[m.maneuverType].saveDC ?? null,
  }));

  const powers = sheet.casting.reduce(
    (total, c) => total + c.powersOnSheet.length + c.customPowers.length,
    0,
  );

  const why = explainSheet(sheet);
  const explain: SheetSummary['explain'] = {
    hitPoints: why.hitPoints,
    armorClass: why.armorClass,
    initiative: why.initiative,
    passivePerception: why.passivePerception,
  };
  for (const ability of ABILITIES) {
    explain[`ability:${ability}`] = why.abilities[ability];
    explain[`save:${ability}`] = why.savingThrows[ability];
  }
  for (const [skill, e] of Object.entries(why.skills)) explain[`skill:${skill}`] = e;
  why.attacks.forEach((e, i) => {
    explain[`attack:${i}`] = e;
  });

  return {
    slug,
    name: sheet.name,
    line: [species, classLine].filter((part) => part !== null && part !== '').join(' · '),
    maxHitPoints: sheet.hitPoints.maximum,
    armorClass: sheet.armorClass.value,
    initiative: sheet.initiative,
    passivePerception: sheet.passivePerception,
    proficiencyBonus: sheet.proficiencyBonus,
    abilityModifiers,
    savingThrows,
    hitDice: sheet.hitPoints.dice
      .filter((d) => d.faces > 0)
      .map((d) => ({ size: `d${d.faces}`, count: d.count })),
    ...(force === undefined
      ? {}
      : { forcePoints: { max: force.points, dcLight: force.saveDC.light ?? force.saveDC.universal, dcDark: force.saveDC.dark ?? force.saveDC.universal } }),
    ...(tech === undefined ? {} : { techPoints: { max: tech.points, dc: tech.saveDC.universal } }),
    ...(superiority === undefined || superiority.diceSize === null
      ? {}
      : { superiority: { quantity: superiority.diceQuantity, size: superiority.diceSize } }),
    attacks: sheet.weapons.map((w) => ({
      name: w.name,
      kind: w.kind,
      toHit: w.attackBonus,
      damage: `${w.damage} ${w.damageType}`,
      damageDice: w.damage,
      damageType: w.damageType,
      properties: w.properties,
    })),
    details: {
      level: sheet.level,
      background: typeof raw.background?.name === 'string' && raw.background.name !== '' ? raw.background.name : null,
      alignment: typeof raw.characteristics?.alignment === 'string' && raw.characteristics.alignment !== '' ? raw.characteristics.alignment : null,
      speed: sheet.speed,
      abilityScores: Object.fromEntries(ABILITIES.map((a) => [a, sheet.abilities[a].score])),
      proficientSaves: ABILITIES.filter((a) => sheet.savingThrows[a].proficient),
      casting: sheet.casting.map((c) => ({
        kind: c.kind,
        source: c.source,
        points: c.points,
        saveDC: c.saveDC.light !== undefined && c.saveDC.dark !== undefined && c.saveDC.light !== c.saveDC.dark
          ? `${c.saveDC.light} / ${c.saveDC.dark}`
          : String(c.saveDC.light ?? c.saveDC.universal),
        attack: [c.attackModifier.light, c.attackModifier.dark].every((v) => v !== undefined) && c.attackModifier.light !== c.attackModifier.dark
          ? `${signedText(c.attackModifier.light as number)} / ${signedText(c.attackModifier.dark as number)}`
          : signedText(c.attackModifier.light ?? c.attackModifier.universal),
        maxPowerLevel: c.maxPowerLevel,
        powers: c.powersOnSheet,
        customPowers: c.customPowers,
      })),
      feats: listFeats(raw),
      customFeatures: (raw.customFeatures ?? []).map((f) => ({ name: f.name.trim(), text: f.content.trim() })),
      languages: raw.customLanguages ?? [],
    },
    species,
    classes: sheet.classes,
    maneuvers,
    powers,
    skills: Object.entries(sheet.skills).map(([name, v]) => ({ name, modifier: v.modifier, proficiency: v.proficiency })),
    explain,
    rollModes: sheet.rollModes,
    ...(features.length === 0 ? {} : { featureEffects: features }),
    ...(limited.length === 0 ? {} : { limitedFeatures: limited }),
    ...(restTraits(raw).length === 0 ? {} : { restTraits: restTraits(raw) }),
    equipment: equipmentOf(raw, compendium, slotOf),
    credits: typeof (raw as { credits?: unknown }).credits === 'number' ? Math.max(0, Math.floor((raw as { credits: number }).credits)) : 0,
    slots: slotsOf(raw, compendium, slotOf),
    turnActions: turnActionsOf(sheet, why, compendium),
    handEdits: computeHandEdits(raw, sheet).map((e) => ({ key: e.key, text: e.text, verdict: e.verdict })),
    warnings: sheet.warnings,
    choices: choiceGaps(raw, compendium, sheet.pendingChoices),
    nextLevels: raw.classes.flatMap((_, index) => nextLevel(raw, compendium, index) ?? []),
  };
}

/**
 * What a short and a long rest give each character, worked out once at startup.
 *
 * The plans are per character because the books are: force points come back only on a
 * long rest, tech points and superiority dice on a short one too, and which applies is
 * stated in that character's own class or archetype text.
 */
export function computeRestPlans(
  root: string,
  charactersDir: string,
): Record<string, Record<RestKind, RestPlan>> {
  const plans: Record<string, Record<RestKind, RestPlan>> = {};
  if (!existsSync(charactersDir)) return plans;
  const compendium = loadCompendium({ root });
  for (const file of readdirSync(charactersDir).filter((f) => f.endsWith('.json'))) {
    const raw = JSON.parse(readFileSync(join(charactersDir, file), 'utf8')) as RawCharacter;
    const sheet = computeSheet(raw, compendium);
    plans[basename(file, '.json')] = {
      short: restPlan(sheet, compendium, 'short'),
      long: restPlan(sheet, compendium, 'long'),
    };
  }
  return plans;
}

/**
 * The plan turned into an actual change for this character, right now.
 *
 * Only fields that would really change are returned: resting when nothing was spent is
 * not an event, and the GM's feed should not fill up with lines that did nothing.
 */
export function applyRest(plan: RestPlan, current: CharacterState, limited: LimitedFeature[] = []): CharacterState {
  const changes: CharacterState = {};
  for (const field of plan.zeroed) {
    const now = current[field as keyof CharacterState];
    if (typeof now === 'number' && now !== 0) changes[field as 'hitPointsLost'] = 0;
  }
  if (plan.hitDiceBack > 0) {
    // Back from the biggest die first: for a multiclass character that is the choice
    // that heals most. For a single class there is no choice to make.
    const used: HitDiceUsed = { ...(current.hitDiceUsed as HitDiceUsed | undefined) };
    let left = plan.hitDiceBack;
    const sizes = Object.keys(used).sort((a, b) => Number(b.slice(1)) - Number(a.slice(1)));
    for (const size of sizes) {
      const back = Math.min(left, usedOf(used, size));
      if (back === 0) continue;
      used[size] = usedOf(used, size) - back;
      left -= back;
    }
    if (left < plan.hitDiceBack) changes.hitDiceUsed = used;
  }
  // Effects that last until a rest end with it (F-065).
  if (Array.isArray(current.holotableEffects)) {
    const before = current.holotableEffects as HolotableEffect[];
    const after = effectsAfter(before, plan.kind);
    if (after.length !== before.length) changes.holotableEffects = after;
  }
  // Healed: the death saving throws start over (F-058).
  if (changes.hitPointsLost === 0) {
    const saves = current.deathSaves as { successes?: number; failures?: number } | undefined;
    if ((saves?.successes ?? 0) > 0 || (saves?.failures ?? 0) > 0) changes.deathSaves = { successes: 0, failures: 0 };
  }
  // Uses of a counted feature come back with the rest its own text names (F-174): rage
  // and Force Shield on a long rest, anything whose text says "short rest" on both.
  const back = featuresBackAfter(limited, plan.kind);
  if (back.length > 0 && typeof current.holotableFeatureUses === 'object' && current.holotableFeatureUses !== null) {
    const spent = { ...(current.holotableFeatureUses as Record<string, number>) };
    let changed = false;
    for (const name of back) {
      if ((spent[name] ?? 0) > 0) {
        spent[name] = 0;
        changed = true;
      }
    }
    if (changed) changes.holotableFeatureUses = spent;
  }
  if (plan.exhaustionDown > 0) {
    const now = current.exhaustion;
    if (typeof now === 'number' && now > 0) {
      changes.exhaustion = Math.max(0, now - plan.exhaustionDown);
    }
  }
  return changes;
}

/**
 * Whether the spent uses of a feature fit the character (F-174): a feature the books
 * count for them, and no more uses than the book gives. Returns why not, or null.
 */
export function checkFeatureUses(summary: SheetSummary | undefined, value: Record<string, number>): string | null {
  if (summary === undefined) return 'для цього персонажа немає обчисленого листа';
  for (const [name, used] of Object.entries(value)) {
    const feature = (summary.limitedFeatures ?? []).find((f) => f.name === name);
    if (feature === undefined) return `у листі немає здібності «${name}», використання якої рахують`;
    if (used > feature.total) return `${name}: використань усього ${feature.total}, а списано ${used}`;
  }
  return null;
}

/**
 * Whether the spent hit dice fit the character: a size they have, no more than they
 * have. Returns why not, or null. The protocol checks the shape; only the server knows
 * the sheet.
 */
export function checkHitDice(summary: SheetSummary | undefined, value: HitDiceUsed): string | null {
  if (summary === undefined) return 'для цього персонажа немає обчисленого листа';
  for (const [size, used] of Object.entries(value)) {
    const have = summary.hitDice.find((d) => d.size === size);
    if (have === undefined) {
      if (used === 0) continue;
      return `у персонажа немає кубиків здоровʼя ${size}`;
    }
    if (used > have.count) return `кубиків здоровʼя ${size} лише ${have.count}`;
  }
  return null;
}

/**
 * Companions (F-039), each computed from its own sheet and its owner's level — the
 * engine already knows how (F-038). Nothing here is stored: a change to the rules or
 * the sheet shows up on the next start.
 */
export function computeCompanions(
  sheets: Record<string, SheetSummary>,
  companionsDir: string,
): Record<string, CompanionSummary> {
  const out: Record<string, CompanionSummary> = Object.create(null) as Record<string, CompanionSummary>;
  if (!existsSync(companionsDir)) return out;
  for (const file of readdirSync(companionsDir).filter((f) => f.endsWith('.json'))) {
    const raw = JSON.parse(readFileSync(join(companionsDir, file), 'utf8')) as RawCompanion;
    const owner = sheets[raw.owner];
    if (owner === undefined) continue;
    const sheet = computeCompanion(raw, owner.details.level, owner.name);
    const slug = basename(file, '.json');
    out[slug] = {
      slug,
      name: sheet.name,
      owner: raw.owner,
      level: sheet.level,
      // Something to fill for the next level (F-139): the GM's card offers it.
      canLevel: companionLevelPlan(raw, owner.details.level, sheet) !== null,
      maxHitPoints: sheet.hitPoints.maximum,
      armorClass: sheet.armorClass,
      initiative: sheet.initiative,
      attacks: sheet.attacks.map((a) => ({ name: a.name, toHit: a.toHit, damage: `${a.damage} ${a.damageType}` })),
      warnings: sheet.warnings,
    };
  }
  return out;
}

/** The two sentences of the book that say how a companion fights — quoted, never retold. */
export const COMPANION_RULES = [
  /Both you and your companion roll initiative, but you act together on the lesser of the two results\./,
  /Unless you use your bonus action to direct your companion, your companion can only use its action to Dash, Dodge, Disengage, Guard, or Hide\./,
];

export function companionRules(root: string): string[] {
  const body = String(loadCompendium({ root }).get('rule', 'ec-customization-options')?.['body'] ?? '');
  return COMPANION_RULES.flatMap((r) => r.exec(body)?.[0] ?? []);
}

/**
 * Companions for paper (F-130): the whole creature, not the three numbers the card
 * needs. Read from the same files and the same engine as everything else; nothing of
 * it is stored (ADR 0003).
 */
export function companionsForPrint(
  sheets: Record<string, SheetSummary>,
  companionsDir: string,
  rules: string[],
): Record<string, CompanionPrint> {
  const out: Record<string, CompanionPrint> = Object.create(null) as Record<string, CompanionPrint>;
  if (!existsSync(companionsDir)) return out;
  for (const file of readdirSync(companionsDir).filter((f) => f.endsWith('.json'))) {
    const raw = JSON.parse(readFileSync(join(companionsDir, file), 'utf8')) as RawCompanion;
    const owner = sheets[raw.owner];
    if (owner === undefined) continue;
    const sheet = computeCompanion(raw, owner.details.level, owner.name);
    // What the book alone would give, to tell which numbers the owner's sheet overrides.
    const byBook = computeCompanion({ ...raw, levelOverride: null, hitPointsMaximumOverride: null }, owner.details.level, owner.name);
    const slug = basename(file, '.json');
    out[slug] = {
      slug,
      name: sheet.name,
      ownerName: owner.name,
      label: sheet.label,
      level: sheet.level,
      proficiencyBonus: sheet.proficiencyBonus,
      size: sheet.size,
      creatureType: sheet.creatureType,
      speed: sheet.speed,
      abilityScores: Object.fromEntries(Object.entries(sheet.abilities).map(([k, v]) => [k, v.score])),
      abilityModifiers: Object.fromEntries(Object.entries(sheet.abilities).map(([k, v]) => [k, v.modifier])),
      armorClass: sheet.armorClass,
      initiative: sheet.initiative,
      maxHitPoints: sheet.hitPoints.maximum,
      hitDice: sheet.hitPoints.hitDice,
      passivePerception: sheet.passivePerception,
      skills: Object.entries(sheet.skills).map(([name, skill]) => ({
        name, ability: skill.ability, proficient: skill.proficient, modifier: skill.modifier,
      })),
      attacks: sheet.attacks,
      resistances: sheet.resistances,
      immunities: sheet.immunities,
      vulnerabilities: sheet.vulnerabilities,
      traits: sheet.traits,
      languages: sheet.languages,
      feats: sheet.feats,
      tool: sheet.tool,
      companionClass: sheet.companionClass,
      warnings: sheet.warnings,
      fromSheet: {
        level: sheet.level !== byBook.level,
        maxHitPoints: sheet.hitPoints.maximum !== byBook.hitPoints.maximum,
      },
      rules,
    };
  }
  return out;
}

const LOOKS: [string, string][] = [
  ['Gender', 'Стать'], ['Age', 'Вік'], ['Height', 'Зріст'], ['Weight', 'Вага'],
  ['Hair', 'Волосся'], ['Eyes', 'Очі'], ['Skin', 'Шкіра'], ['Place of Birth', 'Місце народження'],
];

const TRAITS: [string, string][] = [
  ['Personality Traits', 'Риса характеру'], ['Ideal', 'Ідеал'], ['Bond', 'Звʼязок'], ['Flaw', 'Вада'],
];

const PROFICIENCY_KINDS: [string, string][] = [
  ['weapon', 'Зброя'], ['armor', 'Броня'], ['tool', 'Інструменти'], ['language', 'Мови'],
];

/** The biography pages (F-144), straight out of the player's own sheet on sw5e.com. */
export function profilesForPrint(charactersDir: string): Record<string, CharacterProfile> {
  const out: Record<string, CharacterProfile> = Object.create(null) as Record<string, CharacterProfile>;
  if (!existsSync(charactersDir)) return out;
  for (const file of readdirSync(charactersDir).filter((f) => f.endsWith('.json'))) {
    const raw = JSON.parse(readFileSync(join(charactersDir, file), 'utf8')) as RawCharacter & {
      characteristics?: Record<string, string>;
      credits?: number;
      notes?: string;
      customProficiencies?: { name: string; type: string }[];
      customLanguages?: string[];
    };
    const c = raw.characteristics ?? {};
    const said = (key: string): string => String(c[key] ?? '').trim();
    out[basename(file, '.json')] = {
      looks: LOOKS.map(([key, label]) => ({ label, value: said(key) })).filter((row) => row.value !== ''),
      appearance: said('Appearance'),
      traits: TRAITS.map(([key, label]) => ({ label, value: said(key) })).filter((row) => row.value !== ''),
      backstory: said('Backstory'),
      credits: typeof raw.credits === 'number' ? raw.credits : 0,
      proficiencies: PROFICIENCY_KINDS
        .map(([kind, label]) => ({
          label,
          names: (raw.customProficiencies ?? []).filter((prof) => prof.type === kind).map((prof) => prof.name),
        }))
        .filter((group) => group.names.length > 0),
      languages: raw.customLanguages ?? [],
      notes: String(raw.notes ?? '').trim(),
    };
  }
  return out;
}
