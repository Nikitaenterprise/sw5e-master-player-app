// Generation 2 of the looks (F-215): twenty children of the eight the owner ticked, ready
// for the gallery — each a LookVariant like the sixty, plus where it came from.
import type { ReactElement } from 'react';
import type { LookData } from '../data.js';
import type { LookVariant } from '../types.js';
import { LOOKS } from '../variants/index.js';
import { breed, type Offspring } from './breed.js';
import { EvolvedSheet } from './Evolved.js';
import { hasShader } from './genome.js';
import { PARENTS } from './parents.js';
import { genomeLine, lookIdea, lookLineage, lookName } from './words.js';

/** The seed of generation 2: the date the owner's summary was saved. Same seed, same twenty. */
export const GENERATION_SEED = 20261219;
export const GENERATION_SIZE = 20;
/** Of the twenty: the middle, this many variations of it, and crosses for the rest. */
export const VARIATIONS = 7;

export interface OffspringLook extends LookVariant {
  /** "2·07": the generation and the child's number, as the card shows it. */
  label: string;
  /** The genome in plain words, for the summary file. */
  genes: string;
  offspring: Offspring;
}

/** A parent's name as the owner knows it from the sixty. */
export function parentName(id: string): string {
  return LOOKS.find((l) => l.id === id)?.name ?? id;
}

export function generationLooks(children: Offspring[]): OffspringLook[] {
  return children.map((o) => {
    const two = String(o.n).padStart(2, '0');
    const id = `gen2-${two}`;
    const View = ({ d }: { d: LookData }): ReactElement => <EvolvedSheet genome={o.genome} uid={id} d={d} />;
    return {
      id, label: `2·${two}`, name: lookName(o), idea: lookIdea(o.genome), borrowed: lookLineage(o, parentName),
      shader: hasShader(o.genome), View, genes: genomeLine(o.genome), offspring: o,
    };
  });
}

export const GENERATION_2: OffspringLook[] = generationLooks(
  breed(PARENTS, { seed: GENERATION_SEED, count: GENERATION_SIZE, variations: VARIATIONS }),
);
