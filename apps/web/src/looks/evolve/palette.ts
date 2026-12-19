// The colours of a bred look (F-215), with readability guaranteed rather than hoped for.
//
// Three of the owner's eight comments say "readable" first. Hues and saturation are genes and
// may land anywhere, so lightness is not: every colour that carries text is lightened or
// darkened step by step until it meets WCAG contrast against what it stands on — 7:1 for body
// text, 4.5:1 for labels and coloured numbers. tests/f215-look-evolution.test.ts checks the
// result for every child.
import { hueStep, wrapHue, type Genome } from './genome.js';

/** "#rrggbb" from hue (deg), saturation and lightness (0..1). */
export function hsl(h: number, s: number, l: number): string {
  const k = (n: number): number => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number): number => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const hex = (x: number): string => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0');
  return `#${hex(f(0))}${hex(f(8))}${hex(f(4))}`;
}

function channels(hex: string): [number, number, number] {
  const v = Number.parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** Relative luminance, as WCAG defines it. */
export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1..21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** A colour laid over another with some opacity, as the eye sees it. */
export function over(top: string, alpha: number, bottom: string): string {
  const t = channels(top);
  const b = channels(bottom);
  return `#${t.map((c, i) => Math.round(c * alpha + (b[i] ?? 0) * (1 - alpha)).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The first lightness from `start`, moving `step` at a time, at which the colour meets the
 * contrast against every background. Light text moves up, dark ink moves down.
 */
function readableOn(h: number, s: number, start: number, step: number, need: number, grounds: string[]): string {
  for (let l = start; l >= 0 && l <= 1; l += step) {
    const c = hsl(h, s, l);
    if (grounds.every((g) => contrast(c, g) >= need)) return c;
  }
  return step > 0 ? '#ffffff' : '#000000';
}

/**
 * A colour used as a fill under dark text (buttons, tiles, gauges): visible against the block
 * (3:1) and light enough that near-black ink on it reads (5.2:1 against pure black leaves room
 * for ink that is only nearly black). A deep blue at the usual lightness fails the second, so
 * it is lightened until it passes.
 */
function fillOn(h: number, s: number, block: string): string {
  for (let l = 0.55; l <= 1; l += 0.02) {
    const c = hsl(h, s, l);
    if (contrast(c, block) >= 3 && contrast(c, '#000000') >= 5.2) return c;
  }
  return '#ffffff';
}

/** A glass pane is this opaque: what is behind it shows, the text on it still reads. */
export const GLASS_ALPHA = 0.82;

/** Where each shader's own colour sits on the wheel; the stars are white and are never tinted. */
const NATIVE_HUE: Partial<Record<Genome['backdrop'], number>> = { lava: 25, lightning: 252, vortex: 22 };

export interface Palette {
  /** Behind everything: the page of the look. */
  ground: string;
  /** Fill of a block. */
  block: string;
  /** The lighter shade of a block: gradients, steel, neutral tiles. */
  blockHi: string;
  /** Hairlines and quiet borders. */
  line: string;
  /** Body text. */
  ink: string;
  /** Second-rank text: subtitles, "of 19". */
  muted: string;
  /** The accent as a fill: bars, edges, buttons. */
  accent: string;
  /** Accent-coloured text and numbers on a block. */
  accentText: string;
  /** Text standing on an accent fill. */
  onAccent: string;
  /** Under an accent button: its depth. */
  accentDeep: string;
  force: string;
  forceText: string;
  onForce: string;
  /** The backdrop of an LCD window. */
  screen: string;
  /** How far the shader's colours are turned to sit with the accent, in degrees. */
  tint: number;
}

export function paletteOf(g: Genome): Palette {
  const ground = hsl(g.groundHue, 0.35, 0.05);
  const block = hsl(g.groundHue, 0.18, 0.12);
  const blockHi = hsl(g.groundHue, 0.14, 0.22);
  const screen = hsl(g.accentHue, 0.3, 0.07);
  // Everything that text stands on in some surface: the darkest and the lightest block,
  // the page itself, a glass pane over a white flash behind it, an LCD window.
  const grounds = [ground, block, blockHi, over(block, GLASS_ALPHA, '#ffffff'), screen];
  const s = g.chroma;
  const accent = fillOn(g.accentHue, 0.95 * s, block);
  const force = fillOn(g.forceHue, 0.95 * s, block);
  const native = NATIVE_HUE[g.backdrop];
  const turn = native === undefined ? 0 : hueStep(native, g.accentHue);
  return {
    ground,
    block,
    blockHi,
    line: hsl(g.groundHue, 0.12, 0.34),
    ink: readableOn(g.groundHue, 0.3, 0.93, 0.01, 7, grounds),
    muted: readableOn(g.groundHue, 0.15, 0.68, 0.02, 4.5, grounds),
    accent,
    accentText: readableOn(g.accentHue, 0.9 * s, 0.66, 0.02, 4.5, grounds),
    onAccent: readableOn(g.accentHue, 0.6, 0.12, -0.02, 4.5, [accent]),
    accentDeep: hsl(g.accentHue, 0.8 * s, 0.24),
    force,
    forceText: readableOn(g.forceHue, 0.9 * s, 0.68, 0.02, 4.5, grounds),
    onForce: readableOn(g.forceHue, 0.6, 0.12, -0.02, 4.5, [force]),
    screen,
    // Only a real clash is turned: lava under a violet accent becomes violet lava; a near
    // match keeps the shader's own colours.
    tint: Math.abs(turn) > 50 ? Math.round(turn) : 0,
  };
}

/** Ukrainian name of a hue, for the description under a look. */
export function hueName(h: number): string {
  const x = wrapHue(h);
  const names: [number, string][] = [
    [12, 'червоний'], [38, 'помаранчевий'], [58, 'золотий'], [80, 'жовто-зелений'], [145, 'зелений'],
    [178, 'бірюзовий'], [205, 'блакитний'], [240, 'синій'], [280, 'фіолетовий'], [320, 'пурпуровий'], [348, 'малиновий'],
  ];
  for (const [upTo, name] of names) if (x < upTo) return name;
  return 'червоний';
}
