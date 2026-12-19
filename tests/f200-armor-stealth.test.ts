// Test for F-200. The sheet says that the armour gets in the way of Stealth.
//
// The book marks some armour "disadvantage on Stealth", and the engine read that flag
// (F-198) — then kept it to itself: not the phone, not the GM's card, not the paper said a
// word. A player in battle armour would roll Stealth as if in clothes. Nobody in the party
// wears such armour today, so the test puts it on a copy of Sandra.
import { describe, it, expect } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { loadGlossary } from '../apps/server/src/glossary.js';
import { RollMode, SkillsPanel } from '../apps/web/src/App.js';
import { PrintSheet } from '../apps/web/src/Print.js';
import type { HolotableEffect, SheetSummary } from '../packages/protocol/src/index.js';

const root = join(import.meta.dirname, '..');
const FROZEN = join(import.meta.dirname, 'fixtures', 'characters');
const { terms } = loadGlossary(join(root, 'state'));
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

/** Sandra, in the armour given (or in her own clothes), with the effects given. */
function sandra(armour: string | null, effects: HolotableEffect[] = []): SheetSummary {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f200-'));
  cpSync(FROZEN, dir, { recursive: true });
  const file = join(dir, 'source-exports', 'sandra-vong.json');
  const raw = JSON.parse(readFileSync(file, 'utf8')) as { equipment: { name: string; quantity: number; category: string; equipped?: boolean }[] };
  if (armour !== null) raw.equipment.push({ name: armour, quantity: 1, category: 'Equipment', equipped: true });
  writeFileSync(file, JSON.stringify(raw));
  return computeSummaries(root, join(dir, 'source-exports'), () => effects)['sandra-vong'] as SheetSummary;
}
const effect = (mode: 'advantage' | 'disadvantage'): HolotableEffect => ({ id: 'e', source: 'Плащ тіней', target: 'skill:Stealth', mode, until: 'manual' } as HolotableEffect);

describe('F-200 броня, що заважає Скритності, каже про це', () => {
  it('рушій: важка броня — недолік на Скритність, і сказано, звідки', () => {
    const armoured = sandra('Battle armor');
    expect(armoured.rollModes?.['skill:Stealth']).toBe('disadvantage');
    expect(armoured.rollModeWhy?.['skill:Stealth']).toEqual(['броня: Battle armor']);
    expect(sandra(null).rollModes?.['skill:Stealth'], 'у своєму одязі — нічого').toBeUndefined();
    expect(sandra('Battle armor', [effect('advantage')]).rollModes?.['skill:Stealth'], 'перевага від ефекту гасить недолік від броні').toBe('both');
    expect(sandra('Battle armor', [effect('advantage')]).rollModeWhy?.['skill:Stealth']).toEqual(['броня: Battle armor', 'ефект: Плащ тіней']);
  });

  it('броня, яка Скритності не заважає, мовчить; невдягнена теж', () => {
    expect(sandra('Beskar weave armor').rollModes?.['skill:Stealth']).toBeUndefined();
  });

  it('телефон: біля Скритності — ▼ і чому', () => {
    const html = renderToStaticMarkup(createElement(SkillsPanel, { sheet: sandra('Battle armor') }));
    const stealth = text(html.slice(html.indexOf('Stealth'), html.indexOf('Stealth') + 600));
    expect(stealth).toContain('▼');
    expect(html).toContain('недолік — броня: Battle armor');
    expect(renderToStaticMarkup(createElement(SkillsPanel, { sheet: sandra(null) })), 'без броні значка немає').not.toContain('▼');
  });

  it('ефект на навичку тепер теж видно на телефоні, не лише в майстра', () => {
    const html = renderToStaticMarkup(createElement(SkillsPanel, { sheet: sandra(null, [effect('disadvantage')]) }));
    expect(html).toContain('недолік — ефект: Плащ тіней');
  });

  it('у майстра: значок той самий, а підказка каже джерело', () => {
    expect(renderToStaticMarkup(createElement(RollMode, { mode: 'disadvantage', why: ['броня: Battle armor'] }))).toContain('недолік — броня: Battle armor');
    expect(renderToStaticMarkup(createElement(RollMode, { mode: 'both' }))).toContain('гасять одне одного');
  });

  it('на папері: ▼ біля Скритності й пояснення внизу', () => {
    const paper = (sheet: SheetSummary): string => text(renderToStaticMarkup(createElement(PrintSheet, {
      sheet, state: {}, glossary: terms, mode: 'both', session: 3, printedAt: new Date(2026, 11, 19),
    })));
    expect(paper(sandra('Battle armor'))).toMatch(/▼ \+\d+ Скритність/);
    expect(paper(sandra('Battle armor'))).toContain('▼ недолік');
    expect(paper(sandra(null)), 'без броні — ні значка, ні пояснення').not.toContain('▼');
  });
});
