// What a look is made of, as genes (F-215).
//
// The sixty looks of F-189 are sixty hand-written components; they cannot be averaged or
// crossed as code. So each liked look is described by the traits it is made of — how the
// sheet is laid out, what its blocks are made of, how its numbers are set, what is behind
// it — and one renderer (Evolved.tsx) draws any combination of those traits. A trait that
// is a choice is a categorical gene; a trait that is a quantity is a numeric gene.
//
// Every allele here came from one of the liked parents (parents.ts says which). Nothing is
// invented: the algorithm only recombines what the owner already said yes to.

/** The categorical genes and their alleles. */
export const CHOICE_GENES = {
  /** How the blocks of the sheet are arranged. */
  layout: ['column', 'bento', 'editorial', 'crawl'],
  /** What every block is made of. */
  surface: ['slab', 'glass', 'tile', 'bare', 'steel', 'device', 'frame'],
  /** How the big numbers are set. */
  numerals: ['mono', 'sans', 'lcd'],
  /** How the labels over the numbers are set. */
  labels: ['tracked', 'glyph', 'crawl', 'plain'],
  /** How hit points and Force points show how much is left. */
  gauge: ['bar', 'ring', 'number'],
  /** What is behind the sheet; the first four are procedural shaders. */
  backdrop: ['lava', 'lightning', 'vortex', 'stars', 'scene', 'flat'],
} as const;

export type ChoiceGene = keyof typeof CHOICE_GENES;
export type Allele<G extends ChoiceGene> = (typeof CHOICE_GENES)[G][number];

/** A numeric gene: its range, and whether it is an angle on the colour wheel. */
export interface NumberSpec {
  min: number;
  max: number;
  /** Hues wrap around: the middle of 350° and 10° is 0°, not 180°. */
  circular?: true;
}

export const NUMBER_GENES = {
  /** Hue of the main accent: hit points, edges, buttons. */
  accentHue: { min: 0, max: 360, circular: true },
  /** Hue of the Force: Force points and their gauge. */
  forceHue: { min: 0, max: 360, circular: true },
  /** Hue the dark ground is tinted with. */
  groundHue: { min: 0, max: 360, circular: true },
  /** How saturated the accents are, 0 grey to 1 full. */
  chroma: { min: 0.25, max: 1 },
  /** Corners: below zero a cut (chamfer) of that many pixels, above zero a rounding. */
  corner: { min: -16, max: 26 },
  /** Light around numbers and edges, 0 none to 1 strong. */
  glow: { min: 0, max: 1 },
  /** Size of the big numbers against the parents' middle size. */
  numberScale: { min: 0.5, max: 1.4 },
  /** Letter spacing of the labels, in em. */
  tracking: { min: 0, max: 0.24 },
  /** How deep a button travels when pressed, in pixels: whether it looks pressable. */
  press: { min: 0, max: 6 },
  /** Air between blocks, in pixels. */
  gap: { min: 6, max: 14 },
} as const satisfies Record<string, NumberSpec>;

export type NumberGene = keyof typeof NUMBER_GENES;

export type Genome = { [G in ChoiceGene]: Allele<G> } & { [G in NumberGene]: number };

export const CHOICE_NAMES = Object.keys(CHOICE_GENES) as ChoiceGene[];
export const NUMBER_NAMES = Object.keys(NUMBER_GENES) as NumberGene[];

/** The backdrops a procedural shader draws. */
export const SHADER_BACKDROPS: readonly Allele<'backdrop'>[] = ['lava', 'lightning', 'vortex', 'stars'];

export function hasShader(g: Pick<Genome, 'backdrop'>): boolean {
  return SHADER_BACKDROPS.includes(g.backdrop);
}

/**
 * Which surfaces can stand on which backdrop and stay readable. The lesson of F-189: glass
 * over a moving shader only hides flatness behind a pretty picture, and bare text over a
 * shader or a coloured scene cannot be read. Opaque surfaces stand on anything.
 */
export function readable(g: Pick<Genome, 'surface' | 'backdrop'>): boolean {
  if (g.surface === 'glass') return g.backdrop === 'scene' || g.backdrop === 'flat';
  if (g.surface === 'bare') return g.backdrop === 'flat';
  return true;
}

/** A button must look like it can be pressed (F-189: flatness is that, not the background). */
export const MIN_PRESS = 3;

/** Shortest way round the wheel from a to b, in degrees, -180..180. */
export function hueStep(a: number, b: number): number {
  return ((((b - a) % 360) + 540) % 360) - 180;
}

export function wrapHue(h: number): number {
  return ((h % 360) + 360) % 360;
}

/** How far a numeric gene moved, as a share of its range (hues: of half a turn). */
export function numberDistance(gene: NumberGene, a: number, b: number): number {
  const spec: NumberSpec = NUMBER_GENES[gene];
  if (spec.circular === true) return Math.abs(hueStep(a, b)) / 180;
  return Math.abs(a - b) / (spec.max - spec.min);
}

/**
 * How different two looks are: one for every choice that differs, plus how far the numbers
 * moved. Two looks closer than about one and a half are, to the eye, the same look
 * recoloured (breed.ts keeps siblings further apart than that).
 */
export function distance(a: Genome, b: Genome): number {
  let d = 0;
  for (const gene of CHOICE_NAMES) if (a[gene] !== b[gene]) d += 1;
  for (const gene of NUMBER_NAMES) d += numberDistance(gene, a[gene], b[gene]);
  return d;
}

/**
 * What makes a look recognisable at a glance — the traits its name is made of (words.ts).
 * Two siblings never share it: otherwise the page shows the same look twice under one name,
 * differing only in shades.
 */
export function signature(g: Genome): string {
  return [g.layout, g.surface, g.backdrop, g.gauge === 'ring' ? 'ring' : '', g.numerals === 'lcd' ? 'lcd' : ''].join('|');
}

/** The value of a gene, kept inside its range (hues wrapped round). */
export function clampNumber(gene: NumberGene, value: number): number {
  const spec: NumberSpec = NUMBER_GENES[gene];
  if (spec.circular === true) return wrapHue(value);
  return Math.min(spec.max, Math.max(spec.min, value));
}

/** Whether a value is a valid allele of the gene. */
export function isAllele<G extends ChoiceGene>(gene: G, value: string): value is Allele<G> {
  return (CHOICE_GENES[gene] as readonly string[]).includes(value);
}
