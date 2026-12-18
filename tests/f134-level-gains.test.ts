// Test for F-134. The engine answers two questions about levels: what the next level of
// a class gives, and which choices the sheet still has not made.
//
// The owner's check: Alister's card shows an unspent level, Nigra's — the species
// increase not chosen; pressing it says what exactly to choose. Everything comes from the
// compendium (the class's `progression`, the archetype's feature documents) and the raw
// sheet; nothing is invented, and a choice that is not in the sheet is named, not guessed.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { RawCharacter } from '../packages/schema/src/rawCharacter.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { choiceGaps, computeSheet, nextLevel, proficiencyAt } from '../packages/engine/src/index.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { Card } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const EXPORTS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const compendium = loadCompendium({ root });
const raw = (slug: string): RawCharacter => JSON.parse(readFileSync(join(EXPORTS, `${slug}.json`), 'utf8')) as RawCharacter;
const gaps = (r: RawCharacter): ReturnType<typeof choiceGaps> => choiceGaps(r, compendium, computeSheet(r, compendium).pendingChoices);
const summaries = computeSummaries(root, EXPORTS);
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('F-134 рушій: що дає наступний рівень і де пробіли', () => {
  it('Алістер: нерозподілений рівень — і у якому класі його підняти', () => {
    const found = gaps(raw('alister'));
    expect(found.map((g) => g.kind)).toEqual(['unspent-level']);
    expect(found[0]?.text).toBe('нерозподілений рівень');
    expect(found[0]?.options).toEqual(['Sentinel']);
  });

  it('пробіли сьогодні — ті, що знає книга й лист: рівні, приріст виду, приріст рис', () => {
    expect(gaps(raw('anam-melekh')).map((g) => g.text)).toEqual([
      'нерозподілений рівень',
      'не вибрано приріст: риса «Weapon Expert»',
      'не вибрано приріст: риса «Fighting Stylist»',
    ]);
    const nigra = gaps(raw('nigra-4'));
    expect(nigra.map((g) => g.kind)).toEqual(['unspent-level', 'ability-choice']);
    expect(nigra[1]?.text).toBe('не вибрано приріст: вид «Mon Calamari»');
    expect(nigra[1]?.options).toEqual(['Інтелект (Intelligence)', 'Мудрість (Wisdom)']);
    expect(gaps(raw('sandra-vong'))[0]?.options, 'Crafter — будь-яка з шести').toHaveLength(6);
    expect(gaps(raw('krinzh-dor')), 'у Крінж-Дора все вибрано').toEqual([]);
  });

  it('наступний рівень Алістера — з таблиці класу: Extra Attack, бонус +3, сили й поінти', () => {
    const gain = nextLevel(raw('alister'), compendium);
    expect(gain).toMatchObject({
      className: 'Sentinel', level: 5, totalLevel: 5,
      proficiencyBonus: { from: 2, to: 3 },
      improvement: false, archetype: false,
      hitDie: { faces: 8, average: 5 },
    });
    expect(gain?.features).toEqual([{ name: 'Extra Attack', from: 'Sentinel' }]);
    expect(gain?.changes).toContainEqual({ label: 'Force Powers Known', from: '13', to: '15' });
    expect(gain?.changes).toContainEqual({ label: 'Force Points', from: '12', to: '15' });
    expect(gain?.changes.map((c) => c.label), 'незмінні стовпці не названо').not.toContain('Ideals Known');
  });

  it('риса архетипу, що росте з рівнем, названа «посилюється», а не новою', () => {
    const gain = nextLevel(raw('nigra-4'), compendium);
    expect(gain?.features).toEqual([
      { name: 'Uncanny Dodge', from: 'Operative' },
      { name: 'Tracker Droid Companion', from: 'Saboteur Practice', again: true },
    ]);
    expect(gain?.changes).toEqual([{ label: 'Sneak Attack', from: '2d6', to: '3d6' }]);
  });

  it('кожна названа фіча є в книзі — нічого не вигадано', () => {
    for (const slug of ['alister', 'anam-melekh', 'krinzh-dor', 'nigra-4', 'sandra-vong']) {
      const gain = nextLevel(raw(slug), compendium);
      for (const f of gain?.features ?? []) {
        const known = compendium.all('feature').some((d) => d.name === f.name)
          || (compendium.get('class', gain?.className ?? '') as { progression?: { features?: string[] }[] } | undefined)
            ?.progression?.some((r) => (r.features ?? []).includes(f.name)) === true;
        expect(known, `${slug}: ${f.name}`).toBe(true);
      }
    }
  });

  it('приріст на 4 рівні й архетип на 3 — сказані; 20 рівень — далі нічого', () => {
    const third = raw('alister');
    third.classes[0] = { ...third.classes[0], levels: 3 } as RawCharacter['classes'][number];
    expect(nextLevel(third, compendium)?.improvement).toBe(true);
    const second = raw('alister');
    const { archetype: _taken, ...young } = second.classes[0] as RawCharacter['classes'][number];
    second.classes[0] = { ...young, levels: 2 };
    expect(nextLevel(second, compendium)?.archetype).toBe(true);
    const top = raw('alister');
    top.classes[0] = { ...top.classes[0], levels: 20 } as RawCharacter['classes'][number];
    expect(nextLevel(top, compendium)).toBeNull();
    expect([1, 4, 5, 8, 9, 13, 17, 20].map(proficiencyAt)).toEqual([2, 2, 3, 3, 4, 5, 6, 6]);
  });

  it('незроблений приріст рівня, бракуючі кидки ХП і архетип — названо, що вибрати', () => {
    const broken = raw('alister');
    const { archetype: _taken, ...bare } = broken.classes[0] as RawCharacter['classes'][number];
    broken.classes[0] = { ...bare, abilityScoreImprovements: [], hitPoints: [3] };
    const found = gaps(broken);
    expect(found.find((g) => g.kind === 'improvement')?.text).toBe('Sentinel: не вибрано приріст характеристик (1 з 1)');
    expect(found.find((g) => g.kind === 'hit-points')?.text).toBe('Sentinel: бракує кидків ХП — 2 з 3');
    expect(found.find((g) => g.kind === 'hit-points')?.choose).toContain('d8');
    const archetype = found.find((g) => g.kind === 'archetype');
    expect(archetype?.options, 'архетипи вартового з книги').toContain('Path of Ethereality');
  });

  it('карточка майстра: «нерозподілений рівень» видно, а натиснеш — сказано, що вибрати', () => {
    const alister = renderToStaticMarkup(createElement(Card, { slug: 'alister', state: {}, sheet: summaries['alister'] }));
    expect(alister).toContain('<details class="choice-gap unspent-level"><summary>⬆ нерозподілений рівень</summary>');
    expect(text(alister)).toContain('Треба вибрати: у якому класі підняти рівень — у своєму чи взяти новий.');
    const nigra = text(renderToStaticMarkup(createElement(Card, { slug: 'nigra-4', state: {}, sheet: summaries['nigra-4'] })));
    expect(nigra).toContain('⬆ не вибрано приріст: вид «Mon Calamari»');
    expect(nigra).toContain('Варіанти: Інтелект (Intelligence) · Мудрість (Wisdom)');
    expect(nigra).toContain('Наступний рівень');
    expect(nigra).toContain('Sneak Attack: 2d6 → 3d6');
    const krinzh = renderToStaticMarkup(createElement(Card, { slug: 'krinzh-dor', state: {}, sheet: summaries['krinzh-dor'] }));
    expect(krinzh, 'без пробілів — без чипів').not.toContain('choice-gap');
  });
});
