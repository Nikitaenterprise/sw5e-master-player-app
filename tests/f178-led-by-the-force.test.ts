// Test for F-178. Half the proficiency bonus on checks that carry none of their own.
//
// The owner's note: check Alister's skill bonuses — the skills he is not proficient in
// should get half the proficiency bonus from a class feature. He was right about the
// rule, and right that it is Alister and nobody else: the archive has
// feature/class-sentinel-led-by-the-force-1.json — "You can add half your proficiency
// bonus to any ability check you make that doesn't already include your proficiency
// bonus." Sentinel 4, bonus 2, half of it is +1, on twelve of his eighteen skills.
//
// This was blocked, and not by code. The golden numbers for Alister were copied off
// sw5e.com by the owner himself and matched the engine exactly — so sw5e.com does NOT
// count this feature, and adding it means parting ways with the source ADR 0001 calls our
// native format. The owner decided on 13.12.2026: the book wins. So the engine adds it,
// the twelve golden numbers are rewritten, and the file says why in a line of its own so
// that no later session "fixes" them back.
//
// What the engine still does not do: decide. The book says "you CAN add", so every screen
// that shows the number also shows where it came from (F-042) — a player who chooses not
// to use it can see what to subtract. Initiative was left out at first — a separate
// question, since it changes the order of a fight; on 23.12.2026 the owner said "by the
// book" there too (F-217), so it gets the same +1 and names it the same way.
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { computeSheet, explainSheet, halfProficiency } from '../packages/engine/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { SKILLS } from '../packages/engine/src/skills.js';
import type { RawCharacter } from '../packages/schema/src/rawCharacter.js';

const root = join(import.meta.dirname, '..');
const FROZEN = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const compendium = loadCompendium({ root });
const PARTY = ['alister', 'anam-melekh', 'krinzh-dor', 'nigra-4', 'sandra-vong'] as const;

const sheetOf = (slug: string): ReturnType<typeof computeSheet> => {
  const raw = JSON.parse(readFileSync(join(FROZEN, `${slug}.json`), 'utf8')) as RawCharacter;
  return computeSheet(raw, compendium);
};

/** The twelve Alister is not proficient in — the ones the owner's note is about. */
const WITHOUT_PROFICIENCY = [
  'Animal Handling', 'Athletics', 'Deception', 'Insight', 'Intimidation', 'Medicine',
  'Nature', 'Performance', 'Persuasion', 'Sleight of Hand', 'Survival', 'Technology',
];

describe('F-178 · половина майстерності на перевірки без володіння', () => {
  it('здібність знайдено в книзі по класу й рівню, а не вписано сюди', () => {
    const found = halfProficiency([{ name: 'Sentinel', levels: 4 }], 2, compendium);
    expect(found, 'Sentinel 4 має Led by the Force').not.toBeNull();
    expect(found?.feature).toBe('Led by the Force');
    expect(found?.bonus, 'половина від 2 — це 1').toBe(1);
    // The book's own sentence, not ours: if it ever stops saying this, nothing is added.
    expect(found?.sentence ?? '').toMatch(/half your proficiency bonus/i);
    expect(found?.sentence ?? '').toMatch(/ability check/i);
    // Below the level that grants it, and for a class that never does: nothing.
    expect(halfProficiency([{ name: 'Berserker', levels: 20 }], 6, compendium), 'берсеркеру не дають').toBeNull();
  });

  it('половина округлюється вниз і росте разом із бонусом майстерності', () => {
    for (const [bonus, half] of [[2, 1], [3, 1], [4, 2], [5, 2], [6, 3]] as [number, number][]) {
      expect(halfProficiency([{ name: 'Sentinel', levels: 4 }], bonus, compendium)?.bonus,
        `бонус ${bonus}`).toBe(half);
    }
  });

  it('у Алістера рівно дванадцять навичок більші на один, і жодна з володінням', () => {
    const alister = sheetOf('alister');
    const withHalf = SKILLS.filter((skill) => alister.skills[skill].halfProficiency !== undefined);
    expect([...withHalf].sort(), 'саме ті дванадцять').toEqual([...WITHOUT_PROFICIENCY].sort());
    for (const skill of SKILLS) {
      const value = alister.skills[skill];
      const ability = alister.abilities[value.ability].modifier;
      if (value.proficiency === 'none') {
        expect(value.modifier, `${skill}: характеристика + половина`).toBe(ability + 1);
        expect(value.halfProficiency?.feature).toBe('Led by the Force');
      } else {
        // "...that doesn't already include your proficiency bonus".
        expect(value.halfProficiency, `${skill}: володіння вже є — половини не буде`).toBeUndefined();
        const extra = value.proficiency === 'Expertise' ? 4 : 2;
        expect(value.modifier, `${skill}: характеристика + володіння`).toBe(ability + extra);
      }
    }
  });

  it('у решти чотирьох не змінилось нічого', () => {
    for (const slug of PARTY.filter((s) => s !== 'alister')) {
      const sheet = sheetOf(slug);
      const any = SKILLS.filter((skill) => sheet.skills[skill].halfProficiency !== undefined);
      expect(any, `${slug}: такої здібності в нього немає`).toEqual([]);
    }
  });

  it('число пояснює себе: у підказці видно, звідки цей +1 (ADR 0007)', () => {
    const alister = sheetOf('alister');
    const why = explainSheet(alister);
    const athletics = why.skills.Athletics;
    const labels = athletics.parts.map((part) => part.label);
    expect(labels.some((l) => l.includes('половина майстерності')), 'рядок про половину').toBe(true);
    expect(labels.some((l) => l.includes('Led by the Force')), 'і названо здібність').toBe(true);
    expect(athletics.parts.find((p) => p.label.includes('половина'))?.value).toBe(1);
    expect(athletics.total, 'сума сходиться з числом листа').toBe(alister.skills.Athletics.modifier);
    // A proficient skill explains itself the old way, with no half in it.
    expect(why.skills.Stealth.parts.map((p) => p.label).some((l) => l.includes('половина')), 'у Stealth половини немає').toBe(false);
  });

  it('ініціатива — теж за книгою (F-217): +1 від Led by the Force, назване в поясненні; пасивна увага не чіпана', () => {
    const alister = sheetOf('alister');
    // Initiative is a Dexterity check with no proficiency in it, so the same sentence adds
    // +1 here. The owner chose the book on 23.12.2026 (docs/ЩО-МУСИТЬ-ЛЮДИНА.md, step 16).
    expect(alister.initiative, 'ініціатива: Спритність + половина майстерності').toBe(alister.abilities.Dexterity.modifier + 1);
    expect(alister.initiativeHalf).toEqual({ feature: 'Led by the Force', bonus: 1 });
    const why = explainSheet(alister);
    expect(why.initiative.parts.map((p) => `${p.label} ${String(p.value)}`), 'гравець бачить, що відняти, якщо не хоче').toContain('половина майстерності (Led by the Force) 1');
    expect(why.initiative.parts.reduce((s, p) => s + p.value, 0), 'частини дають число').toBe(alister.initiative);
    for (const name of PARTY.filter((p) => p !== 'alister')) {
      const other = sheetOf(name);
      expect(other.initiative, `${name}: ініціатива — як була`).toBe(other.abilities.Dexterity.modifier);
      expect(other.initiativeHalf, name).toBeUndefined();
    }
    // Passive perception follows Perception, and Perception is proficient, so it is
    // untouched either way — the number the owner copied off sw5e.com still holds.
    expect(alister.passivePerception).toBe(10 + alister.skills.Perception.modifier);
    expect(alister.skills.Perception.halfProficiency).toBeUndefined();
  });

  it('золотий тест знає, що це свідоме розходження зі sw5e.com', () => {
    const golden = JSON.parse(readFileSync(join(root, 'tests', 'golden', 'alister.expected.json'), 'utf8')) as Record<string, unknown>;
    const said = String(golden['_розходження'] ?? '');
    expect(said, 'у файлі сказано, що це рішення, а не помилка').toContain('НЕ ВИПРАВЛЯТИ НАЗАД');
    expect(said, 'названо здібність').toContain('Led by the Force');
    expect(said, 'названо фічу й рішення власника').toMatch(/F-178/);
    const skills = golden['skillModifiers'] as Record<string, number>;
    const alister = sheetOf('alister');
    for (const skill of WITHOUT_PROFICIENCY) {
      expect(skills[skill], `${skill}: у золотому тесті вже за книгою`)
        .toBe(alister.skills[skill as (typeof SKILLS)[number]].modifier);
    }
  });
});
