// Procedural shaders of the look gallery (F-189), honest about their cost.
//
// Three rules from the feature's record, all kept here and nowhere else — a look never
// calls requestAnimationFrame or getContext itself, it only hands a fragment shader to
// <Shader>:
//  1. A cap on pixel density. A phone with devicePixelRatio 3 would otherwise compute nine
//     pixels for every one the eye can tell apart; we draw at most PIXEL_CAP per CSS pixel.
//  2. Nothing is drawn when it cannot be seen: off screen the canvas and its GPU context are
//     dropped (browsers allow only ~16 live contexts, and the page has thirty shaders), and
//     while the tab is hidden the shared loop stops.
//  3. prefers-reduced-motion: one still frame, no loop.
//
// All shaders on the page share one requestAnimationFrame loop, so the meter at the top can
// say honestly how many are drawing and at what frame rate — and that the GPU sleeps when
// none is.
import { useEffect, useRef, type ReactElement } from 'react';

/** At most this many device pixels per CSS pixel. */
export const PIXEL_CAP = 1.5;
/** Seconds into the animation the still frame is taken at, for reduced motion. */
const STILL_TIME = 7.3;

/** The canvas size in device pixels, with the density cap and the look's own scale. */
export function canvasSize(cssWidth: number, cssHeight: number, dpr: number, scale = 1): { width: number; height: number } {
  const ratio = Math.min(Math.max(dpr, 1), PIXEL_CAP) * scale;
  return { width: Math.max(1, Math.round(cssWidth * ratio)), height: Math.max(1, Math.round(cssHeight * ratio)) };
}

export type ShaderMode = 'off' | 'paused' | 'still' | 'loop';

/** What a shader should do now. Off screen it gives its GPU context back. */
export function shaderMode(s: { onScreen: boolean; pageVisible: boolean; reducedMotion: boolean }): ShaderMode {
  if (!s.onScreen) return 'off';
  if (!s.pageVisible) return 'paused';
  return s.reducedMotion ? 'still' : 'loop';
}

/**
 * Shared helpers every look's shader may use: hash, value noise, fBm (after Inigo Quilez's
 * articles on noise and fBm, iquilezles.org), and a 2D rotation.
 */
export const PRELUDE = `precision mediump float;
uniform float u_time;
uniform vec2 u_res;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0; float a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.02 + vec2(17.0, 9.0); a *= 0.5; }
  return v;
}
mat2 rot(float a) { float c = cos(a); float s = sin(a); return mat2(c, -s, s, c); }
`;

const VERTEX = `attribute vec2 a_pos; void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }`;

interface Runner { draw: (seconds: number) => void }

const looping = new Set<Runner>();
let frameRequest = 0;
let framesDrawn = 0;
let pageVisible = typeof document === 'undefined' ? true : !document.hidden;
const watchers = new Set<() => void>();

function tick(now: number): void {
  framesDrawn += 1;
  for (const runner of looping) runner.draw(now / 1000);
  frameRequest = looping.size > 0 && pageVisible ? requestAnimationFrame(tick) : 0;
}

function wake(): void {
  if (frameRequest === 0 && looping.size > 0 && pageVisible) frameRequest = requestAnimationFrame(tick);
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    pageVisible = !document.hidden;
    for (const watcher of watchers) watcher();
    wake();
  });
}

/** For the meter: frames drawn so far by the shared loop, and how many shaders are in it. */
export function shaderStats(): { frames: number; drawing: number } {
  return { frames: framesDrawn, drawing: looping.size };
}

interface Live { canvas: HTMLCanvasElement; gl: WebGLRenderingContext; time: WebGLUniformLocation | null; res: WebGLUniformLocation | null }

/** A canvas with its program, or null when the browser has no WebGL or the shader is wrong. */
function build(host: HTMLElement, fragment: string): Live | null {
  const canvas = document.createElement('canvas');
  canvas.className = 'lk-canvas';
  const gl = canvas.getContext('webgl', { antialias: false, alpha: true, depth: false, powerPreference: 'low-power', premultipliedAlpha: false });
  if (gl === null) return null;
  const compile = (type: number, source: string): WebGLShader | null => {
    const shader = gl.createShader(type);
    if (shader === null) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS) !== true) {
      console.warn(gl.getShaderInfoLog(shader));
      return null;
    }
    return shader;
  };
  const vs = compile(gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl.FRAGMENT_SHADER, PRELUDE + fragment);
  const program = gl.createProgram();
  if (vs === null || fs === null || program === null) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) return null;
  gl.useProgram(program);
  // One triangle bigger than the screen: no seam down the diagonal.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'a_pos');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  host.appendChild(canvas);
  return { canvas, gl, time: gl.getUniformLocation(program, 'u_time'), res: gl.getUniformLocation(program, 'u_res') };
}

/**
 * A procedural layer. It fills its parent (position it with CSS); the look's own
 * background under it is what is seen without WebGL, so every look must look finished
 * without its shader too. `scale` below 1 draws coarser — for shaders that are blurry anyway.
 */
export function Shader({ frag, className = '', scale = 1 }: { frag: string; className?: string; scale?: number }): ReactElement {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (el === null) return undefined;
    let live: Live | null = null;
    let broken = false;
    let onScreen = false;
    let frames = 0;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const draw = (seconds: number): void => {
      if (live === null) return;
      const { canvas, gl } = live;
      const size = canvasSize(el.clientWidth, el.clientHeight, window.devicePixelRatio, scale);
      if (canvas.width !== size.width || canvas.height !== size.height) {
        canvas.width = size.width;
        canvas.height = size.height;
        gl.viewport(0, 0, size.width, size.height);
      }
      gl.uniform1f(live.time, seconds);
      gl.uniform2f(live.res, size.width, size.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      frames += 1;
      el.dataset['frames'] = String(frames);
    };
    const runner: Runner = { draw };

    const drop = (): void => {
      if (live === null) return;
      live.gl.getExtension('WEBGL_lose_context')?.loseContext();
      live.canvas.remove();
      live = null;
    };

    const update = (): void => {
      const mode = shaderMode({ onScreen, pageVisible, reducedMotion: motion.matches });
      if (mode === 'off') drop();
      else if (live === null && !broken) {
        live = build(el, frag);
        broken = live === null;
        el.dataset['gl'] = broken ? 'none' : 'yes';
      }
      if (mode === 'loop' && live !== null) looping.add(runner);
      else looping.delete(runner);
      if (mode === 'still') draw(STILL_TIME);
      el.dataset['mode'] = live === null && mode !== 'off' ? 'no-gl' : mode;
      wake();
    };

    const seen = new IntersectionObserver((entries) => {
      onScreen = entries.some((e) => e.isIntersecting);
      update();
    }, { rootMargin: '80px' });
    seen.observe(el);
    watchers.add(update);
    motion.addEventListener('change', update);
    return () => {
      seen.disconnect();
      watchers.delete(update);
      motion.removeEventListener('change', update);
      looping.delete(runner);
      drop();
    };
  }, [frag, scale]);
  return <div ref={host} className={`lk-shader ${className}`} data-mode="off" aria-hidden="true" />;
}
