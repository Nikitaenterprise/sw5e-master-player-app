// What one look of the gallery is (F-189).
import type { ReactElement } from 'react';
import type { LookData } from './data.js';

export interface LookVariant {
  /** Short, Latin, unique: it names the CSS scope (.lk-<id>) and the saved choice. */
  id: string;
  /** What the owner calls it, in Ukrainian. */
  name: string;
  /** One to three sentences: what the structure is and why it reads as Star Wars. */
  idea: string;
  /** The technique taken and where from — not "inspired by", the actual trick. */
  borrowed: string;
  /** True when a procedural shader draws part of it. */
  shader: boolean;
  /** The sheet in this look. Reads only from d — every look shows the same numbers. */
  View: (props: { d: LookData }) => ReactElement;
}
