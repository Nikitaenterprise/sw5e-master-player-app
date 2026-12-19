// Test for F-203. A finished feature says how its tests were seen to fail.
//
// "The tests must fail without the feature" had been a rule from day one, and still two
// deliberate breaks out of eight went past all of them (F-198): nobody had to show that
// anything had ever failed. From F-203 on the record of a feature says what was broken on
// purpose and which check caught it — and a feature without that is not finished.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const read = (path: string): string => readFileSync(join(root, path), 'utf8');
const FIRST = 203;

/** F-199 was registered before the rule but made after it. */
const bound = (id: number): boolean => id >= FIRST || id === 199;

interface Feature { id: number; text: string }
const features: Feature[] = read('docs/ФІЧІ.md').split(/^(?=### F-\d{3} · )/m).slice(1)
  .map((text) => ({ id: Number(text.slice(6, 9)), text }));

/** The paragraph after the heading, up to the next bold heading. */
const proofIn = (text: string): string => /^\*\*Зламано навмисно:\*\*([^]*?)(?=\n\*\*|\n\n|$(?![^]))/m.exec(text)?.[1]?.trim() ?? '';

describe('F-203 доказ, що тест ловить поломку', () => {
  it('кожна готова фіча каже, що в ній зламали і що впало', () => {
    const done = features.filter((f) => bound(f.id) && f.text.includes('**Статус:** готова'));
    expect(done.length, 'готові фічі знайдено').toBeGreaterThan(0);
    const silent = done.filter((f) => !/[ву]па[вл]|пада/.test(proofIn(f.text))).map((f) => `F-${String(f.id)}`);
    expect(silent, 'немає рядка **Зламано навмисно:** зі словами, яка перевірка впала').toEqual([]);
  });

  it('правило стоїть там, де його читають перед роботою', () => {
    expect(read('docs/ПРОЦЕС.md')).toContain('**Зламано навмисно:**');
    expect(read('CLAUDE.md')).toContain('**Зламано навмисно:**');
  });

  it('порожній рядок чи рядок без висновку доказом не вважається', () => {
    expect(proofIn('**Зламано навмисно:**\n**Тести:** впала одна')).toBe('');
    expect(proofIn('**Зламано навмисно:** прибрано перевірку —\nвпала «друга».\n**Тести:** а')).toBe('прибрано перевірку —\nвпала «друга».');
  });
});
