// Weapons by parts (F-088): a weapon is a chassis with parts put into it — an emitter, a
// crystal, a cell, a lens. While nothing is put in, the sheet shows nothing more.
//
// Which parts sit in which weapon is a choice, and it is not in the sw5e.com sheet (its
// `equipment` has a name, a count and "equipped"; the sheet is re-exported after every
// level and would wipe it). So it lives in a file of its own, as the deployments do:
// state/characters/modifications/<slug>.json.
//
// What a part gives comes from two places, in this order:
//   - a homebrew item of the same name (F-066, F-068): its effects, exactly as the owner
//     wrote them — "attacks" there means the weapon it sits in;
//   - the book (the compendium's item modifications and cells): the one sentence the app
//     can read — "+N bonus to attack rolls made with this weapon" — counts; everything
//     else the book says is shown for the table to apply by hand, and the line says so.
// A silent zero never happens: a part is either counted, or shown as by hand, or named as
// unknown. A part made for another kind of weapon (a lightweapon crystal in a blaster) is
// marked, not refused — the GM decides at the table.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { weaponTarget, type HolotableEffect, type WeaponPart } from '@holotable/protocol';
import type { Compendium } from '../../../packages/compendium/src/index.js';

/** The parts file as it lives on disk. Ours, not sw5e.com's. */
export interface RawModifications {
  character: string;
  /** Weapon name, as on the sheet → the parts put into it, by name. */
  weapons: Record<string, string[]>;
  holotable: { format: 'modifications'; version: number };
}

/** Problems with a parts file, in Ukrainian; empty — the file is fine. */
export function checkRawModifications(data: unknown): string[] {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return ['файл частин мусить бути обʼєктом JSON'];
  const o = data as Record<string, unknown>;
  const problems: string[] = [];
  if (typeof o['character'] !== 'string' || !/^[a-z0-9-]+$/.test(o['character'])) problems.push('character — slug персонажа латиницею');
  const weapons = o['weapons'];
  if (typeof weapons !== 'object' || weapons === null || Array.isArray(weapons)) problems.push('weapons — обʼєкт «назва зброї: [частини]»');
  else {
    for (const [weapon, parts] of Object.entries(weapons as Record<string, unknown>)) {
      if (!Array.isArray(parts) || !parts.every((p) => typeof p === 'string' && p.trim() !== '')) {
        problems.push(`частини зброї «${weapon}» — список назв`);
      }
    }
  }
  const h = o['holotable'] as Record<string, unknown> | undefined;
  if (h?.['format'] !== 'modifications') problems.push('holotable.format мусить бути "modifications"');
  return problems;
}

/** A homebrew item, as far as a part needs it: its effects and the owner's note. */
export interface HomebrewPart {
  note?: string;
  effects?: { target: string; bonus?: number; mode?: 'advantage' | 'disadvantage' }[];
}

const ATTACK_BONUS = /\+(\d+) bonus to attack(?: and damage)? rolls made with (?:this|the)/i;
const KIND_OF_CLASS: [RegExp, string][] = [[/blaster/i, 'blaster'], [/lightweapon/i, 'lightweapon'], [/vibroweapon/i, 'vibroweapon']];

const SKILL_UK: Record<string, string> = {
  Intimidation: 'Залякування', Persuasion: 'Переконання', Deception: 'Обман', Performance: 'Виступ',
  Perception: 'Уважність', Stealth: 'Скритність', Insight: 'Проникливість', Athletics: 'Атлетика',
};

/** One effect, as the line under the weapon says it: a bonus and what it is to, in Ukrainian. */
function said(target: string, bonus: number | undefined, mode: string | undefined, weapon: string): string {
  const what = target === weaponTarget(weapon) || target === 'attacks' ? 'влучання'
    : target.startsWith('skill:') ? (SKILL_UK[target.slice(6)] ?? target.slice(6))
      : target;
  if (mode !== undefined) return `${mode === 'advantage' ? 'перевага' : 'недолік'}: ${what}`;
  return `${(bonus ?? 0) >= 0 ? '+' : ''}${bonus ?? 0} ${what}`;
}

/** The first sentence of the book's text, short enough for a line under a weapon. */
function firstSentence(text: string): string {
  const one = text.replace(/\s+/g, ' ').trim().split(/(?<=\.)\s/)[0] ?? '';
  return one.length > 180 ? `${one.slice(0, 177)}…` : one;
}

/**
 * The parts of one character's weapons: what each one gives, in words for the sheet, and
 * the effects the engine counts (permanent while the part is in).
 */
export function partsOf(
  raw: RawModifications | null,
  compendium: Compendium,
  homebrew: Record<string, HomebrewPart>,
): { effects: HolotableEffect[]; parts: { weapon: string; parts: WeaponPart[] }[] } {
  const effects: HolotableEffect[] = [];
  const out: { weapon: string; parts: WeaponPart[] }[] = [];
  for (const [weapon, names] of Object.entries(raw?.weapons ?? {})) {
    const list: WeaponPart[] = [];
    names.forEach((partName, index) => {
      const id = (n: number): string => `part:${weapon}:${index}:${n}`;
      const own = homebrew[partName];
      if (own !== undefined) {
        const counted: string[] = [];
        (own.effects ?? []).forEach((e, n) => {
          const target = e.target === 'attacks' ? weaponTarget(weapon) : e.target;
          effects.push({
            id: id(n), source: partName, target, until: 'manual',
            ...(e.bonus === undefined ? {} : { bonus: e.bonus }),
            ...(e.mode === undefined ? {} : { mode: e.mode }),
          });
          counted.push(said(target, e.bonus, e.mode, weapon));
        });
        list.push({ name: partName, counted, ...(own.note === undefined || own.note === '' ? {} : { byHand: own.note }), from: 'homebrew' });
        return;
      }
      const doc = compendium.get('enhanced-item', partName);
      if (doc === undefined) {
        list.push({ name: partName, counted: [], unknown: true, from: 'book' });
        return;
      }
      const text = String(doc['description'] ?? doc['text'] ?? '');
      const counted: string[] = [];
      const bonus = ATTACK_BONUS.exec(text);
      if (bonus !== null) {
        effects.push({ id: id(0), source: partName, target: weaponTarget(weapon), bonus: Number(bonus[1]), until: 'manual' });
        counted.push(said(weaponTarget(weapon), Number(bonus[1]), undefined, weapon));
      }
      // Whatever the one readable sentence does not cover stays the table's.
      const rest = bonus === null ? text : text.replace(ATTACK_BONUS, '');
      const more = /damage|saving throw|disadvantage|advantage|instead|DC|force|tech/i.test(rest);
      const equipment = compendium.get('equipment', weapon);
      const kind = KIND_OF_CLASS.find(([re]) => re.test(String(equipment?.['weaponClassification'] ?? '')))?.[1];
      const subtype = String(doc['subtype'] ?? '');
      const fits = doc['itemType'] !== 'itemModification' || kind === undefined || subtype === kind;
      list.push({
        name: partName,
        counted,
        ...(bonus === null || more ? { byHand: firstSentence(text) } : {}),
        ...(fits ? {} : { mismatch: `частина для «${subtype}», а зброя — «${kind ?? '?'}»: вирішує майстер` }),
        from: 'book',
      });
    });
    if (list.length > 0) out.push({ weapon, parts: list });
  }
  return { effects, parts: out };
}

/** Reads one character's parts file; none, or broken — nothing is put in (and the problem is said). */
export function loadModifications(dir: string, slug: string): { raw: RawModifications | null; problem: string | null } {
  const file = join(dir, `${slug}.json`);
  if (!existsSync(file)) return { raw: null, problem: null };
  try {
    const data = JSON.parse(readFileSync(file, 'utf8')) as unknown;
    const problems = checkRawModifications(data);
    if (problems.length > 0) return { raw: null, problem: `state/characters/modifications/${slug}.json: ${problems.join('; ')}` };
    return { raw: data as RawModifications, problem: null };
  } catch (error) {
    return { raw: null, problem: `state/characters/modifications/${slug}.json зламаний: ${(error as Error).message}` };
  }
}
