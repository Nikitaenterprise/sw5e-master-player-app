// All looks of the gallery, in the order the owner sees them (F-189). The count is the one
// the feature's record names; tests/f189-look-gallery.test.ts holds the two together.
import type { LookVariant } from '../types.js';
import { CORE_LOOKS } from './core.js';
import { SET_A } from './set-a.js';
import { SET_B } from './set-b.js';
import { SET_C } from './set-c.js';
import { SET_D } from './set-d.js';

export const LOOKS: LookVariant[] = [...CORE_LOOKS, ...SET_A, ...SET_B, ...SET_C, ...SET_D];
