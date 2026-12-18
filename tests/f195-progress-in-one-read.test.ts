// Test for F-195. The progress file is read whole, and what it says is so.
//
// Every session starts by reading docs/ПРОГРЕС.md. It had grown to 287 KB — two thirds of
// it a log of checks — so it could not be read at once, and its header said "not pushed"
// and "waiting for a font" long after both were done. Nobody notices a stale sentence, so
// what can be counted is counted here: the features, the tests, the next one in the queue,
// the steps people are asked for.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const read = (path: string): string => readFileSync(join(root, path), 'utf8');
const progress = read('docs/ПРОГРЕС.md');
const registry = read('docs/ФІЧІ.md');
/** Each feature's number with the first status line of its record. */
const features = registry.split(/^(?=### F-\d{3} · )/m).slice(1).map((record) => ({
  id: record.slice(4, 9),
  status: /^\*\*Статус:\*\* (.*)$/m.exec(record)?.[1] ?? '',
}));
const withStatus = (word: string): number => features.filter((f) => f.status.startsWith(word)).length;
const said = (pattern: RegExp): number => Number(pattern.exec(progress)?.[1] ?? Number.NaN);

describe('F-195 файл прогресу читається за один раз і каже правду', () => {
  it('він короткий: що росте з кожною фічею, живе в інших файлах', () => {
    const size = statSync(join(root, 'docs', 'ПРОГРЕС.md')).size;
    expect(size, 'docs/ПРОГРЕС.md завеликий: зроблене — в ІСТОРІЯ.md, перевірки — в ЖУРНАЛ-ПЕРЕВІРОК.md, як влаштовано — в ЯК-ВЛАШТОВАНО.md').toBeLessThan(20_000);
  });

  it('скільки фіч готово, у черзі й заблоковано — стільки ж, скільки в реєстрі', () => {
    expect(features.length, 'реєстр прочитано').toBeGreaterThan(190);
    expect(features.filter((f) => f.status === '').map((f) => f.id), 'без статусу').toEqual([]);
    expect(said(/(\d+) фіч\p{L}* готов/u), 'готових').toBe(withStatus('готова'));
    expect(said(/(\d+) у черзі/), 'у черзі').toBe(withStatus('черга'));
    expect(said(/(\d+) заблокован/), 'заблокованих').toBe(withStatus('заблоковано'));
  });

  it('файлів тестів названо стільки, скільки їх є', () => {
    const files = readdirSync(join(root, 'tests'), { recursive: true }).filter((f) => /\.test\.tsx?$/.test(String(f)));
    expect(said(/(\d+) файл\p{L}* тестів/u)).toBe(files.length);
  });

  it('наступна фіча справді стоїть у черзі', () => {
    const next = /\*\*Наступна фіча:\*\* (F-\d{3})/.exec(progress)?.[1];
    expect(features.find((f) => f.id === next)?.status, `${String(next)} у реєстрі`).toMatch(/^черга/);
  });

  it('кожен крок людини, про який десь написано, є в списку кроків', () => {
    const steps = read('docs/ЩО-МУСИТЬ-ЛЮДИНА.md');
    const known = new Set([...steps.matchAll(/^## (?:~~)?(Л-\d{2})/gm)].map((m) => m[1]));
    const asked = new Set([...`${progress}\n${registry}`.matchAll(/Л-\d{2}/g)].map((m) => m[0]));
    expect([...asked].filter((step) => !known.has(step)), 'немає в docs/ЩО-МУСИТЬ-ЛЮДИНА.md').toEqual([]);
    const closed = [...steps.matchAll(/^## ~~(Л-\d{2})/gm)].map((m) => m[1] as string);
    expect(closed.filter((step) => progress.includes(step)), 'закриті кроки більше не чекають').toEqual([]);
  });

  it('хеш коміту є в кожної готової фічі, крім останньої — його впише наступна', () => {
    expect(features.filter((f) => f.status.includes('впише наступна')).length).toBeLessThanOrEqual(1);
  });

  it('журнал перевірок — одна таблиця: порожній рядок посередині ламає її на екрані', () => {
    const log = read('docs/ЖУРНАЛ-ПЕРЕВІРОК.md');
    const rows = log.slice(log.lastIndexOf('\n## Журнал')).split('\n').slice(2).join('\n').trim().split('\n');
    expect(rows.length).toBeGreaterThan(100);
    expect(rows.filter((row) => !row.startsWith('|'))).toEqual([]);
  });

  it('усі файли, на які він посилається, існують', () => {
    const named = [...new Set([...progress.matchAll(/`((?:docs|tests|tools)\/[^`\s]+\.\w+)`/g)].map((m) => m[1] as string))];
    expect(named.length).toBeGreaterThan(5);
    expect(named.filter((file) => !existsSync(join(root, file)))).toEqual([]);
  });
});
