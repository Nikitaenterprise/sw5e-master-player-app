// The eight looks the owner ticked in the F-189 gallery (summary of 19.12.2026), as genes,
// with a weight each — the parents of generation 2 (F-215).
//
// The genes were read off each look's own code and CSS (variants/*.tsx, *.css): its layout,
// its surfaces, its fonts and colours. The weights are the owner's comments turned into
// numbers, and the rule is written next to each so it can be argued with:
//  - the comment praises the whole look ("readable, on theme, all the essentials there,
//    intuitive") — the highest weight;
//  - "readable", "neat layout" — high; "at least readable" — middle; "acceptable" or a tick
//    with no word — a plain middle;
//  - the comment praises ONE idea of a look ("the ring idea is cool", "concept cool, execution
//    bad") — that one gene keeps a high weight, the rest of the look gets a low one;
//  - "cool, but not needed" — low everywhere: liked, yet not wanted at the table.
import type { ChoiceGene, Genome, NumberGene } from './genome.js';

export type Gene = ChoiceGene | NumberGene;

export interface Parent {
  /** The look's id in the F-189 set. */
  id: string;
  /** How much the owner's comment says the look is wanted, 0..1. */
  fitness: number;
  /** Genes the comment singles out, with their own weight. */
  credit?: Partial<Record<Gene, number>>;
  /** For the page: how the comment became the weight, in the owner's language. */
  why: string;
  genome: Genome;
}

export const PARENTS: Parent[] = [
  {
    id: 'liquid-glass',
    fitness: 0.45,
    why: '«прийнятно» — середня вага',
    genome: {
      layout: 'column', surface: 'glass', numerals: 'sans', labels: 'plain', gauge: 'bar', backdrop: 'scene',
      accentHue: 158, forceHue: 158, groundHue: 225, chroma: 0.8,
      corner: 26, glow: 0.3, numberScale: 0.95, tracking: 0, press: 1, gap: 12,
    },
  },
  {
    id: 'alien-script',
    fitness: 0.85,
    why: '«читабельно й акуратна верстка» — висока вага',
    genome: {
      layout: 'editorial', surface: 'bare', numerals: 'mono', labels: 'glyph', gauge: 'number', backdrop: 'flat',
      accentHue: 41, forceHue: 201, groundHue: 240, chroma: 0.8,
      corner: 0, glow: 0, numberScale: 1.4, tracking: 0.24, press: 6, gap: 14,
    },
  },
  {
    id: 'force-lightning',
    fitness: 0.6,
    why: '«щонайменше читабельно й видно головне» — вага вище середньої',
    genome: {
      layout: 'column', surface: 'slab', numerals: 'mono', labels: 'tracked', gauge: 'number', backdrop: 'lightning',
      accentHue: 252, forceHue: 255, groundHue: 258, chroma: 0.9,
      corner: -12, glow: 0.8, numberScale: 0.8, tracking: 0.18, press: 5, gap: 8,
    },
  },
  {
    id: 'bento',
    fitness: 0.5,
    why: 'галочка без коментаря — середня вага',
    genome: {
      layout: 'bento', surface: 'tile', numerals: 'sans', labels: 'plain', gauge: 'bar', backdrop: 'flat',
      accentHue: 22, forceHue: 222, groundHue: 222, chroma: 1,
      corner: 22, glow: 0, numberScale: 1.3, tracking: 0.12, press: 4, gap: 8,
    },
  },
  {
    id: 'seven-segment',
    fitness: 0.15,
    credit: { numerals: 0.8 },
    why: '«концептуально прикольно, реалізація — ні» — сегментні цифри беремо з високою вагою, решту майже ні',
    genome: {
      layout: 'column', surface: 'device', numerals: 'lcd', labels: 'plain', gauge: 'number', backdrop: 'flat',
      accentHue: 92, forceHue: 92, groundHue: 210, chroma: 0.3,
      corner: 18, glow: 0, numberScale: 0.85, tracking: 0.08, press: 5, gap: 12,
    },
  },
  {
    id: 'mustafar',
    fitness: 1,
    why: '«читабельно, в тематиці планети, усе головне на місці, інтуїтивно зрозуміло» — найвища вага',
    genome: {
      layout: 'column', surface: 'slab', numerals: 'sans', labels: 'tracked', gauge: 'bar', backdrop: 'lava',
      accentHue: 25, forceHue: 31, groundHue: 10, chroma: 0.95,
      corner: -16, glow: 0.6, numberScale: 1.1, tracking: 0.14, press: 5, gap: 10,
    },
  },
  {
    id: 'opening-crawl',
    fitness: 0.2,
    why: '«прикольно, але не треба» — низька вага всюди',
    genome: {
      layout: 'crawl', surface: 'frame', numerals: 'mono', labels: 'crawl', gauge: 'number', backdrop: 'stars',
      accentHue: 45, forceHue: 45, groundHue: 234, chroma: 1,
      corner: 3, glow: 0.2, numberScale: 0.7, tracking: 0.18, press: 4, gap: 8,
    },
  },
  {
    id: 'maelstrom',
    fitness: 0.4,
    credit: { gauge: 1 },
    why: '«задумка з кільцем прикольна» — кільце ХП беремо з найвищою вагою, решту — нижче середньої',
    genome: {
      layout: 'column', surface: 'steel', numerals: 'mono', labels: 'tracked', gauge: 'ring', backdrop: 'vortex',
      accentHue: 19, forceHue: 196, groundHue: 270, chroma: 0.95,
      corner: 20, glow: 0.4, numberScale: 0.5, tracking: 0.2, press: 5, gap: 12,
    },
  },
];

/** The weight of one parent for one gene: what the comment singled out, or the look's own. */
export function weight(parent: Parent, gene: Gene): number {
  return parent.credit?.[gene] ?? parent.fitness;
}
