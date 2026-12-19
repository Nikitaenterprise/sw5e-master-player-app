// How a bred look is described to the owner (F-215): its name, what it is made of, and
// where each trait came from. All of it is generated from the genome and its origins, so the
// words can never drift from what is drawn.
import { CHOICE_NAMES, NUMBER_NAMES, type Allele, type ChoiceGene, type Genome } from './genome.js';
import { hueName } from './palette.js';
import type { Offspring } from './breed.js';
import type { Gene } from './parents.js';

/** Ukrainian words for every allele: as a trait in a sentence. */
export const ALLELE_WORDS: { [G in ChoiceGene]: Record<Allele<G>, string> } = {
  layout: {
    column: 'колонка блоків',
    bento: 'бенто-сітка плиток різного розміру',
    editorial: 'журнальна верстка: імʼя боком уздовж краю, великі заголовки',
    crawl: 'головне рівно вгорі, решта відлітає в перспективу, як титри',
  },
  surface: {
    slab: 'плити темного каменю з підсвіченим краєм',
    glass: 'рідке скло',
    tile: 'глухі кольорові плитки',
    bare: 'без панелей — лише шрифт і тонкі лінії',
    steel: 'сталеві сегменти з чорним кантом',
    device: 'корпус приладу з утопленим екраном',
    frame: 'темні рамки з яскравим кантом',
  },
  numerals: {
    mono: 'моноширинні цифри',
    sans: 'грубі гротескні цифри',
    lcd: 'цифри у ЖК-віконцях із тінню вимкнених сегментів',
  },
  labels: {
    tracked: 'дрібні розріджені капітелі',
    glyph: 'заголовки Букво-троном',
    crawl: 'титрові капітелі по центру',
    plain: 'звичайні підписи',
  },
  gauge: {
    bar: 'ХП і Сила — смугами',
    ring: 'ХП і Сила — дугами одного кільця',
    number: 'ХП і Сила — самими числами',
  },
  backdrop: {
    lava: 'під листом тече лава (шейдер)',
    lightning: 'по краях тріщать блискавки (шейдер)',
    vortex: 'угорі крутиться вир (шейдер)',
    stars: 'зоряне поле (шейдер)',
    scene: 'кольорова сцена за склом',
    flat: 'рівне темне тло',
  },
};

/** What each gene is called on the page. */
export const GENE_WORDS: Record<Gene, string> = {
  layout: 'розкладка', surface: 'поверхня', numerals: 'цифри', labels: 'підписи', gauge: 'шкала ХП', backdrop: 'тло',
  accentHue: 'акцент', forceHue: 'колір Сили', groundHue: 'відтінок тла', chroma: 'насиченість', corner: 'кути',
  glow: 'світіння', numberScale: 'розмір цифр', tracking: 'розрядка', press: 'хід кнопок', gap: 'повітря',
};

const SURFACE_NAME: Record<Allele<'surface'>, string> = {
  slab: 'Плити', glass: 'Скло', tile: 'Плитки', bare: 'Чистий шрифт', steel: 'Сталь', device: 'Прилад', frame: 'Рамки',
};
const BACKDROP_NAME: Record<Allele<'backdrop'>, string> = {
  lava: 'над лавою', lightning: 'у блискавках', vortex: 'під виром', stars: 'серед зір', scene: 'над сценою', flat: 'на рівному тлі',
};
const LAYOUT_NAME: Record<Allele<'layout'>, string> = { column: '', bento: 'Бенто: ', editorial: 'Журнал: ', crawl: 'Титри: ' };

/** A short name: what it is made of and what it stands on, plus its most striking trait. */
export function lookName(o: Offspring): string {
  if (o.kind === 'middle') return 'Середина всіх восьми';
  const g = o.genome;
  const head = LAYOUT_NAME[g.layout];
  const body = `${SURFACE_NAME[g.surface]} ${BACKDROP_NAME[g.backdrop]}`;
  const extra = [g.gauge === 'ring' ? 'кільце' : '', g.numerals === 'lcd' ? 'ЖК-цифри' : ''].filter((x) => x !== '');
  const text = `${head}${head === '' ? body : body.toLowerCase()}`;
  return extra.length === 0 ? text : `${text}, ${extra.join(', ')}`;
}

function corners(c: number): string {
  if (c < -2) return `кути зрізані на ${String(Math.round(-c))} px`;
  if (c > 2) return `кути заокруглені на ${String(Math.round(c))} px`;
  return 'кути прямі';
}

/** What the look is, in two sentences — every trait from the genome. */
export function lookIdea(g: Genome): string {
  const shape = `${ALLELE_WORDS.layout[g.layout]}; ${ALLELE_WORDS.surface[g.surface]}; ${ALLELE_WORDS.backdrop[g.backdrop]}.`;
  const type = `${ALLELE_WORDS.numerals[g.numerals]}, ${ALLELE_WORDS.labels[g.labels]}, ${ALLELE_WORDS.gauge[g.gauge]}.`;
  const colour = `Акцент ${hueName(g.accentHue)}, Сила — ${hueName(g.forceHue)}, ${corners(g.corner)}.`;
  return `${capital(shape)} ${capital(type)} ${colour}`;
}

function capital(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const REPAIR_WORDS = {
  readable: 'скло чи голий текст над шейдером або сценою не читаються (урок F-189)',
  press: 'кнопка мусить мати хід, інакше не видно, що її можна натиснути (урок F-189)',
} as const;

/**
 * Where the traits came from: the parents and which genes each gave, then the mutations and
 * the repairs. `names` turns a parent's id into the name the owner knows it by.
 */
export function lookLineage(o: Offspring, names: (id: string) => string): string {
  const parts: string[] = [];
  if (o.kind === 'middle') {
    parts.push('Середина всіх восьми: кожна риса — та, за яку найбільше зважених голосів; кольори, кути й розміри — зважене середнє.');
  } else if (o.kind === 'variation') {
    parts.push('Варіація середини.');
  } else {
    const [a, b] = o.parents.map(names);
    parts.push(`Батьки: ${a ?? '?'} × ${b ?? '?'}.`);
    for (const id of o.parents) {
      const genes = CHOICE_NAMES.filter((g) => { const x = o.origin[g]; return x.kind === 'parent' && x.id === id; });
      if (genes.length > 0) parts.push(`${names(id)} → ${genes.map((g) => GENE_WORDS[g]).join(', ')}.`);
    }
  }
  const mutated = CHOICE_NAMES.filter((g) => o.origin[g].kind === 'mutation');
  const nudged = NUMBER_NAMES.filter((g) => o.origin[g].kind === 'mutation');
  if (mutated.length > 0) {
    parts.push(`Мутація: ${mutated.map((g) => `${GENE_WORDS[g]} — ${(ALLELE_WORDS[g] as Record<string, string>)[o.genome[g]] ?? ''}`).join('; ')}.`);
  }
  if (nudged.length > 0) parts.push(`Зсунуто: ${nudged.map((g) => GENE_WORDS[g]).join(', ')}.`);
  for (const gene of [...CHOICE_NAMES, ...NUMBER_NAMES]) {
    const x = o.origin[gene];
    if (x.kind === 'repair') parts.push(`Виправлено ${GENE_WORDS[gene]}: ${REPAIR_WORDS[x.rule]}.`);
  }
  return parts.join(' ');
}

/** The genome in one line of plain words, for the summary file: enough to breed from again. */
export function genomeLine(g: Genome): string {
  const choices = CHOICE_NAMES.map((gene) => `${gene}=${g[gene]}`);
  const numbers = NUMBER_NAMES.map((gene) => `${gene}=${String(Math.round(g[gene] * 100) / 100)}`);
  return [...choices, ...numbers].join(' ');
}
