// Test for F-215: generation 2 of the looks, bred from the eight the owner ticked.
//
// What it holds: the parents are exactly the eight of the owner's summary, with the weights
// his comments give; the algorithm is seeded (same seed, same twenty); the first child is the
// true middle of all eight; every trait of every child came from where the page says it did,
// and nothing came from nowhere; the lessons of F-189 hold in every child (no glass or bare
// text over a shader, buttons that travel, no twins); every colour that carries text reads;
// every child shows the same numbers and takes them from the data; the styles stay in their
// box; the gallery shows the twenty first and the sixty as before; the summary carries the
// genes, so the next generation can be bred from the file alone. The pressing of buttons and
// the contrast as the browser really draws it are in tests/browser/f215-look-evolution.browser.ts.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LOOKS } from '../apps/web/src/looks/variants/index.js';
import { LOOK_DATA, requiredMarks, type LookData } from '../apps/web/src/looks/data.js';
import { Gallery } from '../apps/web/src/looks/Gallery.js';
import { summaryText } from '../apps/web/src/looks/choices.js';
import { PARENTS, weight, type Gene } from '../apps/web/src/looks/evolve/parents.js';
import { MIN_APART, MIN_FROM_PARENT, breed, middle } from '../apps/web/src/looks/evolve/breed.js';
import {
  CHOICE_GENES, CHOICE_NAMES, MIN_PRESS, NUMBER_GENES, NUMBER_NAMES, SHADER_BACKDROPS,
  distance, hasShader, hueStep, readable, signature, type Genome, type NumberGene, type NumberSpec,
} from '../apps/web/src/looks/evolve/genome.js';
import { GLASS_ALPHA, contrast, over, paletteOf } from '../apps/web/src/looks/evolve/palette.js';
import { ALLELE_WORDS } from '../apps/web/src/looks/evolve/words.js';
import { GENERATION_2, GENERATION_SEED, GENERATION_SIZE, VARIATIONS, parentName } from '../apps/web/src/looks/evolve/generation.js';

const root = join(import.meta.dirname, '..');
const EVOLVE = join(root, 'apps', 'web', 'src', 'looks', 'evolve');
const evolveFiles = readdirSync(EVOLVE).map((f) => join(EVOLVE, f));

/** The text a person sees: tags out, entities back. */
const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
const children = GENERATION_2.map((l) => l.offspring);
/** Hues wrap round the wheel; the other numbers do not. */
const circular = (gene: NumberGene): boolean => (NUMBER_GENES[gene] as NumberSpec).circular === true;
const options = { seed: GENERATION_SEED, count: GENERATION_SIZE, variations: VARIATIONS };

/** The owner's summary of 19.12.2026: the number of each ticked look in the gallery and its id. */
const TICKED: [number, string][] = [
  [2, 'liquid-glass'], [15, 'alien-script'], [18, 'force-lightning'], [33, 'bento'],
  [37, 'seven-segment'], [40, 'mustafar'], [54, 'opening-crawl'], [60, 'maelstrom'],
];

describe('F-215 · покоління 2: двадцять нащадків уподобаних виглядів', () => {
  it('батьки — рівно ті вісім, що відмічені в підсумку огляду, з тими самими номерами', () => {
    expect(PARENTS.map((p) => p.id)).toEqual(TICKED.map(([, id]) => id));
    for (const [n, id] of TICKED) expect(LOOKS[n - 1]?.id, `№${String(n)} у першому наборі — це «${id}»`).toBe(id);
  });

  it('гени батьків — з опису генів: кожен вибір — відомий алель, кожне число — у межах', () => {
    for (const p of PARENTS) {
      for (const gene of CHOICE_NAMES) expect(CHOICE_GENES[gene] as readonly string[], `${p.id}: ${gene}`).toContain(p.genome[gene]);
      for (const gene of NUMBER_NAMES) {
        const spec = NUMBER_GENES[gene];
        expect(p.genome[gene], `${p.id}: ${gene}`).toBeGreaterThanOrEqual(spec.min);
        expect(p.genome[gene], `${p.id}: ${gene}`).toBeLessThanOrEqual(spec.max);
      }
    }
  });

  it('кожен алель є хоча б в одного батька: алгоритм не вигадує того, чого власник не бачив', () => {
    for (const gene of CHOICE_NAMES) {
      const seen = new Set(PARENTS.map((p) => p.genome[gene]));
      for (const allele of CHOICE_GENES[gene]) expect(seen.has(allele), `«${gene}=${allele}» немає в жодного батька`).toBe(true);
    }
  });

  it('вага — з коментарів: Мустафар найвищий, Титри найнижчі; у Сегментів цінні цифри, у Маельстріму — кільце', () => {
    const by = (id: string): (typeof PARENTS)[number] => {
      const p = PARENTS.find((x) => x.id === id);
      if (p === undefined) throw new Error(id);
      return p;
    };
    const fitness = PARENTS.map((p) => p.fitness);
    expect(by('mustafar').fitness, '«читабельно, в тематиці, усе на місці» — найвища').toBe(Math.max(...fitness));
    expect(by('seven-segment').fitness, '«реалізація — ні» — найнижча вага самого вигляду').toBe(Math.min(...fitness));
    expect(by('opening-crawl').fitness, '«прикольно, але не треба» — низька').toBeLessThan(0.3);
    expect(weight(by('seven-segment'), 'numerals'), '«концептуально прикольно» — сегментні цифри').toBeGreaterThan(0.7);
    expect(weight(by('seven-segment'), 'surface')).toBeLessThan(0.2);
    expect(weight(by('maelstrom'), 'gauge'), '«задумка з кільцем прикольна» — кільце').toBe(1);
    expect(weight(by('maelstrom'), 'surface')).toBeLessThan(0.5);
    for (const p of PARENTS) expect(p.why.length, `${p.id}: пояснення ваги`).toBeGreaterThan(10);
  });

  it('те саме насіння — те саме покоління; інше насіння — інше', () => {
    const again = breed(PARENTS, options);
    expect(again).toEqual(children);
    const other = breed(PARENTS, { ...options, seed: GENERATION_SEED + 1 });
    expect(other.map((c) => signature(c.genome))).not.toEqual(children.map((c) => signature(c.genome)));
  });

  it('двадцять нащадків: середина, сім її варіацій і дванадцять схрещувань; позначки й назви не повторюються', () => {
    expect(GENERATION_2).toHaveLength(20);
    expect(children.map((c) => c.kind)).toEqual(['middle', ...Array<string>(7).fill('variation'), ...Array<string>(12).fill('cross')]);
    const ids = GENERATION_2.map((l) => l.id);
    expect(new Set(ids).size).toBe(20);
    for (const id of ids) expect(id).toMatch(/^gen2-\d\d$/);
    for (const id of ids) expect(LOOKS.some((l) => l.id === id), `${id} збігається з позначкою першого набору`).toBe(false);
    const names = GENERATION_2.map((l) => l.name);
    expect(new Set(names).size, `назви повторюються: ${names.join(' | ')}`).toBe(20);
    for (const look of GENERATION_2) {
      expect(look.idea.length, `${look.label}: що це`).toBeGreaterThan(60);
      expect(look.borrowed.length, `${look.label}: походження`).toBeGreaterThan(15);
    }
  });

  it('перший — справжня середина: кожна риса — переможець зваженого голосу, кожне число — зважене середнє', () => {
    const m = children[0]?.genome;
    if (m === undefined) throw new Error('немає першого');
    expect(m).toEqual(middle(PARENTS));
    // Recomputed here by hand, apart from breed.ts: the definition, not a copy of the code.
    for (const gene of CHOICE_NAMES.filter((g) => g !== 'backdrop')) {
      const tally = new Map<string, number>();
      for (const p of PARENTS) tally.set(p.genome[gene], (tally.get(p.genome[gene]) ?? 0) + weight(p, gene));
      const top = Math.max(...tally.values());
      expect(tally.get(m[gene]), `${gene}: ${m[gene]} — не той, за кого більше голосів`).toBe(top);
    }
    // The backdrop in two rounds: shader or not, then which.
    let onShader = 0;
    let plain = 0;
    for (const p of PARENTS) {
      if (SHADER_BACKDROPS.includes(p.genome.backdrop)) onShader += weight(p, 'backdrop');
      else plain += weight(p, 'backdrop');
    }
    expect(hasShader(m), 'шейдер чи ні — за більшістю ваги').toBe(onShader >= plain);
    for (const gene of NUMBER_NAMES) {
      const total = PARENTS.reduce((s, p) => s + weight(p, gene), 0);
      if (circular(gene)) {
        const x = PARENTS.reduce((s, p) => s + weight(p, gene) * Math.cos((p.genome[gene] * Math.PI) / 180), 0);
        const y = PARENTS.reduce((s, p) => s + weight(p, gene) * Math.sin((p.genome[gene] * Math.PI) / 180), 0);
        const hue = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
        expect(Math.abs(hueStep(hue, m[gene])), `${gene}: середнє кольорів як кутів`).toBeLessThan(1e-6);
      } else {
        const mean = PARENTS.reduce((s, p) => s + weight(p, gene) * p.genome[gene], 0) / total;
        expect(m[gene], `${gene}: зважене середнє`).toBeCloseTo(mean, 9);
      }
    }
    // The middle of a hue near red is red, not cyan: 350° and 10° meet at 0°.
    const two = PARENTS.slice(0, 2).map((p, i) => ({ ...p, fitness: 1, credit: {}, genome: { ...p.genome, accentHue: i === 0 ? 350 : 10 } }));
    expect(Math.abs(hueStep(0, middle(two).accentHue))).toBeLessThan(1e-6);
  });

  it('кожна риса має походження, і воно правдиве', () => {
    const center = children[0]?.genome as Genome;
    for (const c of children) {
      for (const gene of [...CHOICE_NAMES, ...NUMBER_NAMES] as Gene[]) {
        const o = c.origin[gene];
        const value = c.genome[gene as keyof Genome];
        if (o.kind === 'vote') expect(value, `${String(c.n)}: ${gene} — від середини`).toEqual(center[gene as keyof Genome]);
        if (o.kind === 'parent') {
          const p = PARENTS.find((x) => x.id === o.id);
          expect(c.parents, `${String(c.n)}: ${gene} від батька, якого немає серед батьків`).toContain(o.id);
          expect(value, `${String(c.n)}: ${gene} — від «${o.id}»`).toEqual(p?.genome[gene as keyof Genome]);
        }
        if (o.kind === 'blend' && !circular(gene as NumberGene)) {
          const [a, b] = o.ids.map((id) => PARENTS.find((x) => x.id === id)?.genome[gene as keyof Genome] as number);
          const lo = Math.min(a ?? 0, b ?? 0);
          const hi = Math.max(a ?? 0, b ?? 0);
          const reach = (hi - lo) * 0.25 + 1e-9;
          expect(value as number, `${String(c.n)}: ${gene} між батьками`).toBeGreaterThanOrEqual(lo - reach);
          expect(value as number, `${String(c.n)}: ${gene} між батьками`).toBeLessThanOrEqual(hi + reach);
        }
      }
      if (c.kind === 'cross') expect(c.parents).toHaveLength(2);
      else expect(c.parents).toHaveLength(PARENTS.length);
    }
  });

  it('уроки першого набору в кожному: скло й голий текст не над шейдером, кнопки мають хід, близнюків немає', () => {
    for (const c of children) {
      const g = c.genome;
      expect(readable(g), `${String(c.n)}: ${g.surface} над ${g.backdrop}`).toBe(true);
      if (hasShader(g)) expect(['glass', 'bare'], `${String(c.n)}: над шейдером`).not.toContain(g.surface);
      expect(g.press, `${String(c.n)}: хід кнопки`).toBeGreaterThanOrEqual(MIN_PRESS);
      for (const p of PARENTS) expect(distance(p.genome, g), `${String(c.n)} — це майже «${p.id}»`).toBeGreaterThanOrEqual(MIN_FROM_PARENT);
    }
    for (const [i, a] of children.entries()) {
      for (const b of children.slice(i + 1)) {
        expect(distance(a.genome, b.genome), `${String(a.n)} і ${String(b.n)} — майже однакові`).toBeGreaterThanOrEqual(MIN_APART);
        expect(signature(a.genome), `${String(a.n)} і ${String(b.n)} — той самий вигляд`).not.toBe(signature(b.genome));
      }
    }
  });

  it('текст читається: кожен колір, що несе текст, має контраст з усім, на чому стоїть', () => {
    for (const look of GENERATION_2) {
      const p = paletteOf(look.offspring.genome);
      const grounds = [p.ground, p.block, p.blockHi, p.screen, over(p.block, GLASS_ALPHA, '#ffffff')];
      for (const g of grounds) {
        expect(contrast(p.ink, g), `${look.label}: основний текст`).toBeGreaterThanOrEqual(7);
        expect(contrast(p.muted, g), `${look.label}: другорядний текст`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(p.accentText, g), `${look.label}: числа акценту`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(p.forceText, g), `${look.label}: числа Сили`).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(p.onAccent, p.accent), `${look.label}: напис на кнопці`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.onForce, p.force), `${look.label}: напис на плитці Сили`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.accent, p.block), `${look.label}: смуга видна на блоці`).toBeGreaterThanOrEqual(3);
    }
  });

  for (const look of GENERATION_2) {
    it(`${look.label} «${look.name}» показує ті самі числа й бере їх із даних`, () => {
      const seen = text(renderToStaticMarkup(createElement(look.View, { d: LOOK_DATA })));
      for (const mark of requiredMarks(LOOK_DATA)) expect(seen, `бракує «${mark}»`).toContain(mark);
      const other: LookData = {
        ...LOOK_DATA, name: 'Перевірна Особа', hp: { now: 7, max: 23 }, armorClass: 17, speed: 35,
        force: { ...LOOK_DATA.force, now: 3, max: 21, dc: 15 },
        attacks: LOOK_DATA.attacks.map((a, i) => ({ ...a, name: `Перевірна зброя ${String(i + 1)}` })),
      };
      const changed = text(renderToStaticMarkup(createElement(look.View, { d: other })));
      for (const mark of requiredMarks(other)) expect(changed, `на інших даних бракує «${mark}»`).toContain(mark);
      for (const stale of ['Сандра Вонг', 'Vibrostaff']) expect(changed, `«${stale}» вписано в розмітку`).not.toContain(stale);
    });
  }

  it('шейдер — лише там, де тло шейдерне, і малює його тільки shader.tsx; огляд не говорить із сервером', () => {
    for (const look of GENERATION_2) {
      const html = renderToStaticMarkup(createElement(look.View, { d: LOOK_DATA }));
      expect(html.includes('lk-shader'), `${look.label}: шейдер і позначка «з шейдером» не збігаються`).toBe(look.shader);
      expect(look.shader).toBe(hasShader(look.offspring.genome));
    }
    for (const file of evolveFiles.filter((f) => /\.tsx?$/.test(f))) {
      const code = readFileSync(file, 'utf8');
      for (const banned of [/requestAnimationFrame/, /getContext/, /new Worker/, /\bset(?:Timeout|Interval)\s*\(/, /WebSocket/, /fetch\(/, /XMLHttpRequest/, /@holotable\/protocol/]) {
        expect(banned.test(code), `${file.slice(root.length + 1)}: ${String(banned)}`).toBe(false);
      }
    }
  });

  it('стилі нащадків не протікають: кожне правило під .ev, жодної анімації, імпорту, шрифту чи адреси в мережі', () => {
    const css = readFileSync(join(EVOLVE, 'evolved.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const banned of ['@import', '@font-face', '@keyframes', 'animation', 'http:', 'https:']) expect(css.includes(banned), banned).toBe(false);
    for (const m of css.matchAll(/(^|[{}])\s*([^{}@]+?)\s*\{/g)) {
      // Every selector starts in the ev namespace: the root .ev itself or a class only it carries.
      for (const selector of (m[2] as string).split(',')) expect(selector.trim(), 'правило не під .ev').toMatch(/^\.ev(-[a-z0-9]+)*([.\s:>]|$)/);
    }
  });

  it('у галереї покоління 2 відкривається першим, із галочкою й коментарем на кожному; перший набір — як був', () => {
    const page = renderToStaticMarkup(createElement(Gallery, { looks: LOOKS, offspring: GENERATION_2, seed: GENERATION_SEED }));
    expect(page).toContain('Покоління 2 · 20');
    expect(page).toContain('Перший набір · 60');
    expect((page.match(/type="checkbox"/g) ?? []).length, 'галочка на кожному з двадцяти').toBe(20);
    expect((page.match(/<textarea/g) ?? []).length).toBe(20);
    for (const p of PARENTS) expect(text(page), `пояснення ваги «${p.id}»`).toContain(parentName(p.id));
    expect(text(page)).toContain('середина всіх восьми');
    const first = renderToStaticMarkup(createElement(Gallery, { looks: LOOKS, offspring: GENERATION_2, seed: GENERATION_SEED, startWith: 'first' }));
    expect((first.match(/type="checkbox"/g) ?? []).length, 'перший набір — шістдесят').toBe(LOOKS.length);
  });

  it('опис під кожним — з його генів, походження — з його батьків', () => {
    for (const look of GENERATION_2) {
      const g = look.offspring.genome;
      for (const gene of ['layout', 'surface', 'backdrop', 'numerals', 'gauge'] as const) {
        const words = (ALLELE_WORDS[gene] as Record<string, string>)[g[gene]] ?? '?';
        expect(look.idea.toLowerCase(), `${look.label}: ${gene}`).toContain(words.toLowerCase());
      }
      if (look.offspring.kind === 'cross') for (const id of look.offspring.parents) expect(look.borrowed).toContain(parentName(id));
    }
  });

  it('підсумок: нащадки окремою частиною з генами — з нього самого можна вивести наступне покоління', () => {
    const when = new Date(2026, 11, 20, 10, 30);
    const [a, b] = GENERATION_2;
    if (a === undefined || b === undefined) throw new Error('порожньо');
    const out = summaryText({ [a.id]: { liked: true, note: 'так' }, [b.id]: { liked: false, note: 'ні' } }, LOOKS, when, GENERATION_2, GENERATION_SEED);
    expect(out).toContain(`Подобається: 0 із ${String(LOOKS.length)}`);
    expect(out).toContain(`Покоління 2 (насіння ${String(GENERATION_SEED)}): подобається 1 із 20`);
    expect(out).toContain(`  ✓ ${a.label} · ${a.name} (${a.shader ? 'з шейдером' : 'без шейдера'})\n     так\n     гени: `);
    expect(out).toContain(`  · ${b.label} · ${b.name}`);
    // The gene line gives every gene back.
    const line = /гени: (.+)/.exec(out)?.[1] ?? '';
    const read = Object.fromEntries(line.split(' ').map((kv) => kv.split('=')));
    for (const gene of CHOICE_NAMES) expect(read[gene], gene).toBe(a.offspring.genome[gene]);
    for (const gene of NUMBER_NAMES) expect(Number(read[gene]), gene).toBeCloseTo(a.offspring.genome[gene], 1);
    // Without the generation the summary is the one F-189 wrote.
    expect(summaryText({}, LOOKS, when)).not.toContain('Покоління 2');
  });
});
