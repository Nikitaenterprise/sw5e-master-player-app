// An interactive evolutionary algorithm over looks (F-215).
//
// The owner is the fitness function: the looks he ticked are the parents, his comments are
// their weights (parents.ts). One generation is bred from them:
//  1. the middle — every choice gene goes to the allele with the most weighted votes, every
//     numeric gene is the weighted mean (hues as angles). This is the "something in between
//     all of them" the owner asked for;
//  2. variations of the middle — one choice gene forced to change, a few numbers nudged;
//  3. crosses — two parents picked by roulette on their weight, each gene taken from one of
//     them (the one the comment favoured more likely), numbers blended between the two
//     (BLX-alpha), then mutated a little.
// Every child is repaired where the lessons of F-189 forbid a combination (readable(),
// MIN_PRESS), and kept only if it is far enough from its siblings and its parents and does
// not share a sibling's signature() — twenty looks that are really twenty, not one look
// recoloured.
//
// The randomness is seeded: the same parents and the same seed give the same generation,
// so the owner sees the same twenty every time he opens the page, and the tests can hold it.
import {
  CHOICE_GENES, CHOICE_NAMES, MIN_PRESS, NUMBER_GENES, NUMBER_NAMES, SHADER_BACKDROPS,
  clampNumber, distance, hueStep, readable, signature, wrapHue,
  type Allele, type ChoiceGene, type Genome, type NumberGene, type NumberSpec,
} from './genome.js';
import { weight, type Gene, type Parent } from './parents.js';

/** mulberry32: small, fast, and the same numbers for the same seed on every machine. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rng = () => number;

/** Normal noise, mean 0, spread 1 (Box–Muller). */
function gauss(rng: Rng): number {
  return Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
}

/** Picks one of the items with a chance proportional to its weight. */
function roulette<T>(rng: Rng, items: readonly { item: T; weight: number }[]): T {
  const total = items.reduce((s, x) => s + x.weight, 0);
  let left = rng() * total;
  for (const x of items) {
    left -= x.weight;
    if (left < 0) return x.item;
  }
  const last = items.at(-1);
  if (last === undefined) throw new Error('roulette over nothing');
  return last.item;
}

export type RepairRule = 'readable' | 'press';

/** Where a child's gene came from: what the page says under each look. */
export type Origin =
  | { kind: 'vote' }
  | { kind: 'parent'; id: string }
  | { kind: 'blend'; ids: [string, string] }
  | { kind: 'mutation' }
  | { kind: 'repair'; rule: RepairRule };

export type OffspringKind = 'middle' | 'variation' | 'cross';

export interface Offspring {
  /** 1..count, in the order shown. */
  n: number;
  kind: OffspringKind;
  /** The parents' ids: all of them for the middle and its variations, two for a cross. */
  parents: string[];
  genome: Genome;
  origin: Record<Gene, Origin>;
}

/** Summed weight of every allele of a gene among the parents. */
export function votes<G extends ChoiceGene>(parents: Parent[], gene: G): Map<Allele<G>, number> {
  const out = new Map<Allele<G>, number>();
  for (const p of parents) {
    const allele = p.genome[gene] as Allele<G>;
    out.set(allele, (out.get(allele) ?? 0) + weight(p, gene));
  }
  return out;
}

/** The allele with the most votes; a tie goes to the one listed first in genome.ts. */
function winner<G extends ChoiceGene>(gene: G, tally: Map<Allele<G>, number>, among?: readonly Allele<G>[]): Allele<G> {
  let best: Allele<G> | undefined;
  let most = -1;
  for (const allele of CHOICE_GENES[gene] as readonly Allele<G>[]) {
    if (among !== undefined && !among.includes(allele)) continue;
    const v = tally.get(allele) ?? 0;
    if (v > most) { best = allele; most = v; }
  }
  if (best === undefined) throw new Error(`no allele for ${gene}`);
  return best;
}

/**
 * The vote for one choice gene. The backdrop is voted in two rounds — shader or not first,
 * then which one — because "has a shader" is a trait of its own (the F-189 gallery filters
 * by it), and splitting the shader votes four ways would hand the win to "no shader" even
 * when most of the weight sits on shaders.
 */
export function vote<G extends ChoiceGene>(parents: Parent[], gene: G): Allele<G> {
  const tally = votes(parents, gene);
  if (gene !== 'backdrop') return winner(gene, tally);
  const shaders = SHADER_BACKDROPS as readonly Allele<G>[];
  let onShader = 0;
  let plain = 0;
  for (const [allele, v] of tally) {
    if (shaders.includes(allele)) onShader += v;
    else plain += v;
  }
  const group = (CHOICE_GENES[gene] as readonly Allele<G>[]).filter((a) => shaders.includes(a) === onShader >= plain);
  return winner(gene, tally, group);
}

/** The weighted mean of a numeric gene; hues are averaged as angles. */
export function mean(parents: Parent[], gene: NumberGene): number {
  const spec: NumberSpec = NUMBER_GENES[gene];
  let total = 0;
  if (spec.circular === true) {
    let x = 0;
    let y = 0;
    for (const p of parents) {
      const w = weight(p, gene);
      const a = (p.genome[gene] * Math.PI) / 180;
      x += w * Math.cos(a);
      y += w * Math.sin(a);
      total += w;
    }
    if (total === 0 || Math.hypot(x, y) < 1e-9) throw new Error(`hues of ${gene} cancel out`);
    return wrapHue((Math.atan2(y, x) * 180) / Math.PI);
  }
  let sum = 0;
  for (const p of parents) {
    const w = weight(p, gene);
    sum += w * p.genome[gene];
    total += w;
  }
  if (total === 0) throw new Error(`no weight on ${gene}`);
  return sum / total;
}

/** The middle of all parents: the look in between all of them. */
export function middle(parents: Parent[]): Genome {
  const out: Record<string, string | number> = {};
  for (const gene of CHOICE_NAMES) out[gene] = vote(parents, gene);
  for (const gene of NUMBER_NAMES) out[gene] = mean(parents, gene);
  return out as Genome;
}

/** Puts one allele into a genome, keeping the type honest. */
function setChoice<G extends ChoiceGene>(g: Genome, gene: G, allele: Allele<G>): void {
  (g as Record<ChoiceGene, string>)[gene] = allele;
}

/** A different allele of the gene, drawn by the parents' votes (one never voted for is never drawn). */
function mutateChoice<G extends ChoiceGene>(rng: Rng, parents: Parent[], gene: G, now: Allele<G>): Allele<G> {
  const options = [...votes(parents, gene)].filter(([a]) => a !== now).map(([item, w]) => ({ item, weight: w }));
  return options.length === 0 ? now : roulette(rng, options);
}

/** How far numbers move in a mutation: a share of the gene's range (hues: of the full turn). */
const NUDGE = 0.12;

function mutateNumber(rng: Rng, gene: NumberGene, value: number): number {
  const spec: NumberSpec = NUMBER_GENES[gene];
  return clampNumber(gene, value + gauss(rng) * NUDGE * (spec.max - spec.min));
}

/**
 * Makes the child obey the rules of F-189, and says which genes it had to change.
 * An unreadable pair (glass or bare text over a shader, bare text over a scene) is fixed on
 * either side — the surface or the backdrop, chosen at random so repairs do not all look alike.
 */
export function repair(rng: Rng, parents: Parent[], g: Genome): Partial<Record<Gene, RepairRule>> {
  const fixed: Partial<Record<Gene, RepairRule>> = {};
  if (!readable(g)) {
    if (rng() < 0.5) {
      const ok = [...votes(parents, 'surface')].filter(([s]) => readable({ surface: s, backdrop: g.backdrop }));
      setChoice(g, 'surface', roulette(rng, ok.map(([item, w]) => ({ item, weight: w }))));
      fixed.surface = 'readable';
    } else {
      const ok = [...votes(parents, 'backdrop')].filter(([b]) => readable({ surface: g.surface, backdrop: b }));
      setChoice(g, 'backdrop', roulette(rng, ok.map(([item, w]) => ({ item, weight: w }))));
      fixed.backdrop = 'readable';
    }
  }
  if (g.press < MIN_PRESS) {
    g.press = MIN_PRESS;
    fixed.press = 'press';
  }
  return fixed;
}

/** Two different parents, each picked with a chance proportional to its weight. */
function couple(rng: Rng, parents: Parent[]): [Parent, Parent] {
  const a = roulette(rng, parents.map((p) => ({ item: p, weight: p.fitness })));
  const b = roulette(rng, parents.filter((p) => p !== a).map((p) => ({ item: p, weight: p.fitness })));
  return [a, b];
}

/** BLX-alpha: a child's number may land a little beyond either parent, not only between. */
const ALPHA = 0.25;

function cross(rng: Rng, a: Parent, b: Parent): { genome: Genome; origin: Record<Gene, Origin> } {
  const genome: Record<string, string | number> = {};
  const origin: Record<string, Origin> = {};
  for (const gene of CHOICE_NAMES) {
    const wa = weight(a, gene);
    const wb = weight(b, gene);
    const from = rng() < wa / (wa + wb) ? a : b;
    genome[gene] = from.genome[gene];
    origin[gene] = { kind: 'parent', id: from.id };
  }
  for (const gene of NUMBER_NAMES) {
    const wa = weight(a, gene);
    const wb = weight(b, gene);
    // Leans towards the parent the comment favoured, spreads a little past both.
    const t = Math.min(1 + ALPHA, Math.max(-ALPHA, wb / (wa + wb) + gauss(rng) * 0.3));
    const va = a.genome[gene];
    const spec: NumberSpec = NUMBER_GENES[gene];
    const step = spec.circular === true ? hueStep(va, b.genome[gene]) : b.genome[gene] - va;
    genome[gene] = clampNumber(gene, va + t * step);
    origin[gene] = { kind: 'blend', ids: [a.id, b.id] };
  }
  return { genome: genome as Genome, origin: origin as Record<Gene, Origin> };
}

/** Siblings closer than this are, to the eye, the same look recoloured. */
export const MIN_APART = 1.5;
/** A child at least this far from every parent is not just a parent again. */
export const MIN_FROM_PARENT = 1;

export interface BreedOptions {
  seed: number;
  /** How many children in all: the middle, then variations, then crosses. */
  count: number;
  variations: number;
}

/** One generation bred from the liked looks. */
export function breed(parents: Parent[], { seed, count, variations }: BreedOptions): Offspring[] {
  if (parents.length < 2) throw new Error('breeding needs at least two parents');
  const rng = random(seed);
  const all = parents.map((p) => p.id);
  const vote0 = (): Record<Gene, Origin> => Object.fromEntries([...CHOICE_NAMES, ...NUMBER_NAMES].map((g) => [g, { kind: 'vote' }])) as Record<Gene, Origin>;

  const center = middle(parents);
  const centerFix = repair(rng, parents, center);
  const centerOrigin = vote0();
  for (const [gene, rule] of Object.entries(centerFix)) centerOrigin[gene as Gene] = { kind: 'repair', rule };
  const children: Offspring[] = [{ n: 1, kind: 'middle', parents: all, genome: center, origin: centerOrigin }];

  const apart = (g: Genome): boolean =>
    children.every((c) => distance(c.genome, g) >= MIN_APART && signature(c.genome) !== signature(g))
    && parents.every((p) => distance(p.genome, g) >= MIN_FROM_PARENT);

  for (let n = 2; n <= count; n += 1) {
    const kind: OffspringKind = n <= 1 + variations ? 'variation' : 'cross';
    let found: Offspring | undefined;
    for (let attempt = 0; attempt < 400 && found === undefined; attempt += 1) {
      let genome: Genome;
      let origin: Record<Gene, Origin>;
      let from: string[];
      if (kind === 'variation') {
        genome = { ...center };
        origin = vote0();
        from = all;
        // Each variation changes a different choice first, so together they walk round the middle.
        const forced = CHOICE_NAMES[(n - 2 + attempt) % CHOICE_NAMES.length] as ChoiceGene;
        for (const gene of CHOICE_NAMES) {
          if (gene !== forced && rng() >= 0.15) continue;
          const next = mutateChoice(rng, parents, gene, genome[gene]);
          if (next !== genome[gene]) { setChoice(genome, gene, next); origin[gene] = { kind: 'mutation' }; }
        }
        for (const gene of NUMBER_NAMES) {
          if (rng() >= 0.5) continue;
          genome[gene] = mutateNumber(rng, gene, genome[gene]);
          origin[gene] = { kind: 'mutation' };
        }
      } else {
        const [a, b] = couple(rng, parents);
        ({ genome, origin } = cross(rng, a, b));
        from = [a.id, b.id];
        for (const gene of CHOICE_NAMES) {
          if (rng() >= 0.12) continue;
          const next = mutateChoice(rng, parents, gene, genome[gene]);
          if (next !== genome[gene]) { setChoice(genome, gene, next); origin[gene] = { kind: 'mutation' }; }
        }
        for (const gene of NUMBER_NAMES) {
          if (rng() >= 0.2) continue;
          genome[gene] = mutateNumber(rng, gene, genome[gene]);
          origin[gene] = { kind: 'mutation' };
        }
      }
      for (const [gene, rule] of Object.entries(repair(rng, parents, genome))) origin[gene as Gene] = { kind: 'repair', rule };
      if (apart(genome)) found = { n, kind, parents: from, genome, origin };
    }
    if (found === undefined) throw new Error(`child ${String(n)}: no look far enough from the others in 400 tries`);
    children.push(found);
  }
  return children;
}
