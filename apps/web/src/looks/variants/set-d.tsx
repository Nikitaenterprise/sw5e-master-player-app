// Looks, set D (F-189): fourteen shader looks, none of them on frosted glass.
import type { CSSProperties, ReactElement } from 'react';
import { percent, signed, type LookData } from '../data.js';
import { Shader } from '../shader.js';
import type { LookVariant } from '../types.js';
import './set-d.css';

type D = LookData;

/** A CSS custom property as inline style (the look's CSS reads it). */
function vars(map: Record<string, string>): CSSProperties {
  return map as CSSProperties;
}

/** Share of a bar as an inline width. */
function fill(now: number, max: number): CSSProperties {
  return { width: `${String(percent(now, max))}%` };
}

/* ====================== 1. star-map ====================== */

const STAR_MAP = `
void main() {
  vec2 p = (gl_FragCoord.xy - vec2(0.5 * u_res.x, 0.66 * u_res.y)) / u_res.x;
  p.y *= 1.25;
  float r = length(p);
  float a = atan(p.y, p.x) + u_time * 0.04;
  float arms = 0.5 + 0.5 * cos(2.0 * (a - 4.2 * log(r + 0.03)));
  float dust = fbm(p * 9.0 + u_time * 0.01);
  float halo = exp(-r * 4.2);
  float core = exp(-r * 14.0);
  float g = (0.25 + 0.75 * arms) * halo * (0.35 + 1.3 * dust);
  vec3 col = vec3(0.012, 0.016, 0.05);
  col += vec3(0.30, 0.45, 1.0) * g * 0.9;
  col += vec3(1.0, 0.72, 0.35) * core * 1.4;
  col += vec3(0.9, 0.5, 0.7) * g * arms * 0.25;
  float cell = hash(floor(gl_FragCoord.xy / 2.0));
  float tw = 0.6 + 0.4 * sin(u_time * 2.0 + cell * 60.0);
  col += step(0.992, cell) * tw * 0.8;
  gl_FragColor = vec4(col, 1.0);
}`;

const SM_SPOTS: { dx: number; dy: number; ly: number; side: 'l' | 'r' }[] = [
  { dx: 38, dy: 20, ly: 14, side: 'l' },
  { dx: 62, dy: 28, ly: 20, side: 'r' },
  { dx: 30, dy: 52, ly: 48, side: 'l' },
  { dx: 70, dy: 60, ly: 56, side: 'r' },
  { dx: 40, dy: 80, ly: 86, side: 'l' },
  { dx: 60, dy: 86, ly: 90, side: 'r' },
];

function StarMap({ d }: { d: D }): ReactElement {
  return (
    <div className="sm">
      <Shader frag={STAR_MAP} />
      <div className="sm-body">
        <header className="sm-title">
          <small>КАРТА СЕКТОРА</small>
          <strong>{d.name}</strong>
          <span>{d.species} · {d.className} {d.level}</span>
        </header>
        <div className="sm-map">
          <svg className="sm-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {SM_SPOTS.map((s, i) => (
              <polyline key={i} points={`${String(s.dx)},${String(s.dy)} ${String(s.side === 'l' ? 27 : 73)},${String(s.ly)}`} />
            ))}
          </svg>
          {d.abilities.map((a, i) => {
            const s = SM_SPOTS[i];
            if (s === undefined) return null;
            return (
              <div key={a.key}>
                <span className="sm-dot" style={{ left: `${String(s.dx)}%`, top: `${String(s.dy)}%` }} />
                <div className={`sm-label sm-${s.side}`} style={{ top: `${String(s.ly)}%` }} title={a.name}>
                  <span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i>
                </div>
              </div>
            );
          })}
        </div>
        <section className="sm-legend">
          <h3>ЛЕГЕНДА</h3>
          <dl>
            <div className="sm-hp"><dt><i className="sm-sym sm-sym-o" />ХП</dt><dd><b>{d.hp.now}</b> / {d.hp.max}<span className="sm-bar"><i style={fill(d.hp.now, d.hp.max)} /></span></dd></div>
            <div className="sm-fp"><dt><i className="sm-sym sm-sym-d" />Сила</dt><dd><b>{d.force.now}</b> / {d.force.max}<span className="sm-bar"><i style={fill(d.force.now, d.force.max)} /></span></dd></div>
            <div><dt><i className="sm-sym sm-sym-s" />КБ</dt><dd><b>{d.armorClass}</b></dd></div>
            <div><dt><i className="sm-sym sm-sym-t" />Ініціатива</dt><dd><b>{signed(d.initiative)}</b></dd></div>
            <div><dt><i className="sm-sym sm-sym-o" />Швидкість</dt><dd><b>{d.speed}</b></dd></div>
            <div><dt><i className="sm-sym sm-sym-d" />СЛ (DC)</dt><dd><b>{d.force.dc}</b></dd></div>
          </dl>
          <p className="sm-arms">{d.attacks.map((a) => <span key={a.name}>{a.name} <b>{signed(a.toHit)}</b></span>)}</p>
          <div className="sm-keys">
            <button type="button">−1 ХП</button>
            <button type="button">+1 ХП</button>
            <button type="button">Відпочинок</button>
          </div>
        </section>
      </div>
    </div>
  );
}

/* ====================== 2. cantina-smoke ====================== */

const CANTINA = `
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  vec2 p = vec2(uv.x * u_res.x / u_res.y, uv.y) * 2.2;
  float t = u_time * 0.07;
  vec2 q = vec2(fbm(p + vec2(0.0, -t * 2.0)), fbm(p + vec2(4.0, 1.0) - t));
  float smoke = fbm(p + 2.4 * q + vec2(0.0, -t * 3.0));
  smoke = smoothstep(0.25, 0.85, smoke);
  vec2 lamp = vec2(0.72, 0.9);
  float glow = exp(-length((uv - lamp) * vec2(1.0, 1.4)) * 2.6);
  vec3 warm = vec3(1.0, 0.62, 0.24);
  vec3 col = vec3(0.07, 0.035, 0.02);
  col += warm * glow * (0.35 + 0.9 * smoke);
  col += vec3(0.30, 0.16, 0.08) * smoke * (0.4 + uv.y * 0.6);
  gl_FragColor = vec4(col, 1.0);
}`;

function Cantina({ d }: { d: D }): ReactElement {
  return (
    <div className="cs">
      <Shader frag={CANTINA} scale={0.6} />
      <div className="cs-body">
        <header className="cs-sign">
          <span className="cs-bolt" /><span className="cs-bolt" />
          <strong>{d.name}</strong>
          <small>{d.species} · {d.className} {d.level}</small>
        </header>
        <div className="cs-bar">
          <div className="cs-coin cs-coin-hp"><small>ХП</small><b>{d.hp.now}</b><span>з {d.hp.max}</span></div>
          <div className="cs-coin"><small>КБ</small><b>{d.armorClass}</b><span>броня</span></div>
          <div className="cs-coin cs-coin-fp"><small>СИЛА</small><b>{d.force.now}</b><span>з {d.force.max}</span></div>
        </div>
        <div className="cs-plank">
          <span>Ініціатива <b>{signed(d.initiative)}</b></span>
          <span>Швидкість <b>{d.speed}</b></span>
          <span>СЛ <b>{d.force.dc}</b></span>
        </div>
        <div className="cs-coasters">
          {d.abilities.map((a) => (
            <div key={a.key} className="cs-coaster" title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
          ))}
        </div>
        <section className="cs-menu">
          <h3>Меню на сьогодні</h3>
          {d.attacks.map((a) => (
            <p key={a.name}><span>{a.name}</span><u /><b>{signed(a.toHit)}</b><em>{a.damage}</em></p>
          ))}
          {d.powers.slice(0, 3).map((p) => <p key={p} className="cs-dish"><span>{p}</span></p>)}
        </section>
        <div className="cs-keys">
          <button type="button">−1 ХП</button>
          <button type="button">+1 ХП</button>
          <button type="button">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}

/* ====================== 3. ion-storm ====================== */

const ION = `
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  vec2 p = vec2(uv.x * u_res.x / u_res.y, uv.y) * 2.0;
  float t = u_time * 0.12;
  vec2 q = vec2(fbm(p + t), fbm(p + vec2(3.1, 7.7) - t));
  float c = fbm(p + 2.8 * q + vec2(t, 0.0));
  vec3 col = mix(vec3(0.03, 0.02, 0.10), vec3(0.32, 0.12, 0.62), smoothstep(0.2, 0.7, c));
  col = mix(col, vec3(0.10, 0.75, 0.95), smoothstep(0.55, 0.95, c * (0.6 + q.x)) * 0.8);
  float slot = floor(u_time * 1.6);
  float strike = step(0.55, hash(vec2(slot, 3.0)));
  float local = fract(u_time * 1.6);
  float flash = strike * exp(-local * 7.0);
  vec2 centre = vec2(0.15 + 0.7 * hash(vec2(slot, 9.0)), 0.7);
  float bolt = exp(-abs(uv.x - centre.x + (fbm(vec2(uv.y * 9.0, slot)) - 0.5) * 0.25) * 60.0) * step(0.35, uv.y);
  col += vec3(0.75, 0.85, 1.0) * (flash * (0.25 + 0.5 * c) + flash * bolt * 1.4);
  gl_FragColor = vec4(col, 1.0);
}`;

function IonStorm({ d }: { d: D }): ReactElement {
  return (
    <div className="is">
      <Shader frag={ION} scale={0.6} />
      <div className="is-body">
        <header className="is-head">
          <div className="is-hazard" />
          <div className="is-title"><i className="is-lamp" /><strong>{d.name}</strong><i className="is-lamp" /></div>
          <div className="is-hazard" />
        </header>
        <div className="is-grid">
          <div className="is-steel is-hp">
            <small>ХП — КОРПУС</small>
            <b>{d.hp.now}</b><span>з {d.hp.max}</span>
            <div className="is-meter"><i style={fill(d.hp.now, d.hp.max)} /></div>
          </div>
          <div className="is-steel is-fp">
            <small>СИЛА — РЕАКТОР</small>
            <b>{d.force.now}</b><span>з {d.force.max}</span>
            <div className="is-meter"><i style={fill(d.force.now, d.force.max)} /></div>
          </div>
        </div>
        <div className="is-steel is-lamps">
          <div><i className="is-lamp is-amber" /><span>КБ</span><b>{d.armorClass}</b></div>
          <div><i className="is-lamp" /><span>ІНІЦ</span><b>{signed(d.initiative)}</b></div>
          <div><i className="is-lamp is-amber" /><span>ШВИДК</span><b>{d.speed}</b></div>
          <div><i className="is-lamp" /><span>СЛ</span><b>{d.force.dc}</b></div>
        </div>
        <div className="is-keys6">
          {d.abilities.map((a) => (
            <div key={a.key} className="is-cap" title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
          ))}
        </div>
        <div className="is-steel is-arms">
          <div className="is-hazard is-thin" />
          {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b><em>{a.damage}</em></p>)}
        </div>
        <div className="is-btns">
          <button type="button" className="is-btn is-red">−1 ХП</button>
          <button type="button" className="is-btn">+1 ХП</button>
          <button type="button" className="is-btn is-yellow">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}

/* ====================== 4. naboo ====================== */

const NABOO = `
float caust(vec2 p, float t) {
  vec2 i = p;
  float c = 1.0;
  float inten = 0.005;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - 3.5 / float(n + 1));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.0);
}
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  vec2 p = mod(uv * vec2(u_res.x / u_res.y, 1.0) * 6.28318, 6.28318) - 250.0;
  float c = caust(p, u_time * 0.5 + 23.0);
  vec3 water = mix(vec3(0.05, 0.28, 0.36), vec3(0.14, 0.55, 0.60), uv.y);
  vec3 col = water + vec3(0.55, 0.9, 0.85) * c * 0.8;
  gl_FragColor = vec4(col, 1.0);
}`;

function Naboo({ d }: { d: D }): ReactElement {
  return (
    <div className="nb2">
      <Shader frag={NABOO} scale={0.6} />
      <div className="nb2-body">
        <header className="nb2-arch">
          <span className="nb2-crest">✦</span>
          <strong>{d.name}</strong>
          <small>{d.species} · {d.className} {d.level}</small>
        </header>
        <div className="nb2-medals">
          <div className="nb2-medal nb2-big"><small>Здоровʼя</small><b>{d.hp.now}</b><span>з {d.hp.max}</span></div>
          <div className="nb2-medal"><small>Захист</small><b>{d.armorClass}</b><span>КБ</span></div>
          <div className="nb2-medal nb2-big"><small>Сила</small><b>{d.force.now}</b><span>з {d.force.max}</span></div>
        </div>
        <div className="nb2-frame nb2-strip">
          <span>Ініціатива <b>{signed(d.initiative)}</b></span>
          <span>Швидкість <b>{d.speed}</b></span>
          <span>СЛ <b>{d.force.dc}</b></span>
        </div>
        <div className="nb2-carts">
          {d.abilities.map((a) => (
            <div key={a.key} className="nb2-cart" title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
          ))}
        </div>
        <section className="nb2-frame nb2-scroll">
          {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b><em>{a.damage}</em></p>)}
          <p className="nb2-feat"><span>{d.feature.name}</span><b>{d.feature.uses}/{d.feature.of}</b></p>
        </section>
        <div className="nb2-keys">
          <button type="button">−1 ХП</button>
          <button type="button">+1 ХП</button>
          <button type="button">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}

/* ====================== 5. orbit ====================== */

const ORBIT = `
void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 c = vec2(0.5 * u_res.x, u_res.y - 0.27 * u_res.x);
  float R = 0.19 * u_res.x;
  vec2 q = (px - c) / R;
  float d2 = dot(q, q);
  vec3 col = vec3(0.012, 0.015, 0.04) + vec3(0.02, 0.03, 0.07) * (px.y / u_res.y);
  float star = step(0.993, hash(floor(px / 2.0)));
  col += star * 0.6;
  float rim = exp(-(sqrt(d2) - 1.0) * 9.0) * step(1.0, sqrt(d2));
  col += vec3(0.25, 0.55, 1.0) * rim * 0.55;
  if (d2 < 1.0) {
    vec3 n = vec3(q, sqrt(1.0 - d2));
    vec3 L = normalize(vec3(-0.6, 0.55, 0.6));
    float dif = clamp(dot(n, L), 0.0, 1.0);
    vec2 sp = vec2(atan(n.x, n.z) + u_time * 0.05, n.y);
    float bands = fbm(vec2(sp.x * 1.5, sp.y * 7.0));
    vec3 land = mix(vec3(0.10, 0.28, 0.55), vec3(0.78, 0.60, 0.36), smoothstep(0.45, 0.62, fbm(sp * 4.0 + 3.0)));
    land = mix(land, vec3(0.95), smoothstep(0.62, 0.8, bands) * 0.55);
    float atm = pow(1.0 - n.z, 3.0);
    col = land * (0.06 + 1.05 * dif) + vec3(0.30, 0.60, 1.0) * atm * (0.3 + 0.9 * dif);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

function Orbit({ d }: { d: D }): ReactElement {
  return (
    <div className="or">
      <Shader frag={ORBIT} />
      <div className="or-body">
        <header className="or-head">
          <strong>{d.name}</strong>
          <small>{d.species} · {d.className} {d.level}</small>
        </header>
        <div className="or-orbit">
          <svg className="or-ring" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <ellipse cx="50" cy="50" rx="42" ry="40" />
            <ellipse cx="50" cy="50" rx="30" ry="27" className="or-inner" />
          </svg>
          {d.abilities.map((a, i) => {
            const turn = (-90 + i * 60) * (Math.PI / 180);
            return (
              <div key={a.key} className="or-node" title={a.name}
                style={{ left: `${String(50 + 42 * Math.cos(turn))}%`, top: `${String(50 + 40 * Math.sin(turn))}%` }}>
                <span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i>
              </div>
            );
          })}
          <div className="or-core">
            <small>ХП</small>
            <b>{d.hp.now}<em>/{d.hp.max}</em></b>
            <small>СИЛА</small>
            <b className="or-fp">{d.force.now}<em>/{d.force.max}</em></b>
          </div>
        </div>
        <div className="or-strip">
          <span>КБ <b>{d.armorClass}</b></span>
          <span>ІНІЦ <b>{signed(d.initiative)}</b></span>
          <span>Швидк. <b>{d.speed}</b></span>
          <span>СЛ <b>{d.force.dc}</b></span>
        </div>
        <div className="or-arms">
          {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b><em>{a.damage}</em></p>)}
        </div>
        <div className="or-keys">
          <button type="button">−1 ХП</button>
          <button type="button">+1 ХП</button>
          <button type="button">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}

/* ====================== 6. thermal ====================== */

const THERMAL = `
vec3 heat(float h) {
  vec3 c = mix(vec3(0.0), vec3(0.28, 0.0, 0.42), smoothstep(0.0, 0.3, h));
  c = mix(c, vec3(0.85, 0.12, 0.25), smoothstep(0.28, 0.5, h));
  c = mix(c, vec3(1.0, 0.62, 0.05), smoothstep(0.48, 0.7, h));
  c = mix(c, vec3(1.0, 0.95, 0.7), smoothstep(0.7, 0.92, h));
  return c;
}
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  vec2 p = vec2(uv.x * u_res.x / u_res.y, uv.y) * 2.4;
  float t = u_time * 0.1;
  float h = fbm(p + vec2(t, -t * 0.6));
  h += 0.5 * fbm(p * 2.0 + vec2(-t * 1.5, 3.0));
  h = h * 0.78 - 0.1;
  vec2 hot = vec2(0.5, 0.55) + 0.06 * vec2(sin(u_time * 0.4), cos(u_time * 0.3));
  h += 0.55 * exp(-pow(length((uv - hot) * vec2(u_res.x / u_res.y, 1.0)) * 3.4, 2.0));
  float row = 0.94 + 0.06 * sin(gl_FragCoord.y * 3.0);
  gl_FragColor = vec4(heat(clamp(h, 0.0, 1.0)) * row, 1.0);
}`;

function Thermal({ d }: { d: D }): ReactElement {
  return (
    <div className="th">
      <div className="th-bezel">
        <div className="th-screen">
          <Shader frag={THERMAL} scale={0.6} />
          <svg className="th-reticle" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <circle cx="50" cy="46" r="28" />
            <circle cx="50" cy="46" r="14" />
            <path d="M50 8V34M50 58V84M12 46H38M62 46H88" />
            <path d="M6 6H14M6 6V14M94 6H86M94 6V14M6 92H14M6 92V84M94 92H86M94 92V84" className="th-corner" />
          </svg>
          <div className="th-body">
            <div className="th-top"><i className="th-rec" />ТЕПЛО · <span>{d.species}</span><span>{d.className} {d.level}</span></div>
            <div className="th-target">{d.name}</div>
            <div className="th-range">
              <div><small>ХП</small><b>{d.hp.now}</b><span>/{d.hp.max}</span></div>
              <div><small>СИЛА</small><b>{d.force.now}</b><span>/{d.force.max}</span></div>
            </div>
            <div className="th-readouts">
              <p><small>КБ</small><b>{d.armorClass}</b></p>
              <p><small>ІНІЦ</small><b>{signed(d.initiative)}</b></p>
              <p><small>ШВИДК</small><b>{d.speed}</b></p>
              <p><small>СЛ</small><b>{d.force.dc}</b></p>
            </div>
            <div className="th-abil">
              {d.abilities.map((a) => (
                <p key={a.key} title={a.name}><small>{a.short}</small><b>{a.score}</b><i>{signed(a.mod)}</i></p>
              ))}
            </div>
            <p className="th-arm">{d.attacks.map((a) => <span key={a.name}>{a.name} {signed(a.toHit)}</span>)}</p>
          </div>
        </div>
        <div className="th-keys">
          <button type="button">−1 ХП</button>
          <button type="button">+1 ХП</button>
          <button type="button">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}

/* ====================== 7. holonet-news ====================== */

const NEWS = `
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float asp = u_res.x / u_res.y;
  float s = (uv.x * asp + uv.y) * 5.0 - u_time * 0.5;
  float stripe = smoothstep(0.35, 0.5, abs(fract(s) - 0.5));
  vec3 col = mix(vec3(0.02, 0.07, 0.20), vec3(0.04, 0.16, 0.42), uv.y);
  col = mix(col, vec3(0.08, 0.26, 0.62), stripe * 0.5);
  float sweep = smoothstep(0.1, 0.0, abs(fract(uv.x * asp * 0.3 - u_time * 0.08) - 0.5)) * 0.1;
  col += vec3(0.4, 0.6, 1.0) * sweep;
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    vec2 c = vec2(fract(0.17 + fi * 0.37 + sin(u_time * 0.1 + fi) * 0.05) * asp, fract(0.3 + fi * 0.21 + u_time * (0.02 + 0.01 * fi)));
    float r = 0.05 + 0.03 * fract(fi * 0.7);
    float ring = smoothstep(r, r * 0.93, length(vec2(uv.x * asp, uv.y) - c));
    col += vec3(0.4, 0.62, 1.0) * ring * 0.1;
  }
  gl_FragColor = vec4(col, 1.0);
}`;

function HolonetNews({ d }: { d: D }): ReactElement {
  const tape = (
    <>
      <span>ХП <b>{d.hp.now}/{d.hp.max}</b></span>
      <span>КБ <b>{d.armorClass}</b></span>
      <span>ІНІЦ <b>{signed(d.initiative)}</b></span>
      <span>ШВИДК <b>{d.speed}</b></span>
      <span>СЛ <b>{d.force.dc}</b></span>
    </>
  );
  return (
    <div className="hn">
      <Shader frag={NEWS} scale={0.6} />
      <div className="hn-body">
        <header className="hn-top">
          <span className="hn-live"><i />НАЖИВО</span>
          <strong>ГОЛОНЕТ · ЕКСТРЕНИЙ ВИПУСК</strong>
        </header>
        <div className="hn-graphic">
          <div className="hn-tile hn-red"><small>ХП</small><b>{d.hp.now}</b><span>з {d.hp.max}</span></div>
          <div className="hn-tile"><small>КБ</small><b>{d.armorClass}</b><span>захист</span></div>
          <div className="hn-tile hn-gold"><small>СИЛА</small><b>{d.force.now}</b><span>з {d.force.max}</span></div>
        </div>
        <div className="hn-board">
          {d.abilities.map((a) => (
            <div key={a.key} title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
          ))}
        </div>
        <div className="hn-lines">
          {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b><em>{a.damage}</em></p>)}
        </div>
        <div className="hn-keys">
          <button type="button">−1 ХП</button>
          <button type="button">+1 ХП</button>
        </div>
        <div className="hn-third">
          <div className="hn-name"><strong>{d.name}</strong></div>
          <div className="hn-sub">{d.species} · {d.className} {d.level} · {d.archetype}</div>
        </div>
        <div className="hn-ticker"><div className="hn-tape">{tape}{tape}</div></div>
      </div>
    </div>
  );
}

/* ====================== 8. opening-crawl ====================== */

/** Also a backdrop of the bred looks (F-215). */
export const CRAWL = `
void main() {
  vec2 px = gl_FragCoord.xy;
  vec3 col = vec3(0.0, 0.0, 0.015);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float cell = 3.0 + fi * 3.0;
    vec2 g = vec2(px.x, px.y + u_time * (6.0 + fi * 10.0)) / cell;
    vec2 id = floor(g);
    float h = hash(id + fi * 31.0);
    vec2 f = fract(g) - 0.5;
    float star = step(0.965 - fi * 0.004, h) * smoothstep(0.5, 0.0, length(f));
    float tw = 0.7 + 0.3 * sin(u_time * (1.0 + h * 3.0) + h * 50.0);
    col += vec3(0.85, 0.9, 1.0) * star * tw * (0.55 + fi * 0.2);
  }
  float haze = fbm(px / u_res.x * 3.0 + 7.0);
  col += vec3(0.02, 0.025, 0.06) * haze;
  gl_FragColor = vec4(col, 1.0);
}`;

function OpeningCrawl({ d }: { d: D }): ReactElement {
  return (
    <div className="oc">
      <Shader frag={CRAWL} />
      <div className="oc-body">
        <header className="oc-head">
          <strong>{d.name}</strong>
          <small>{d.species} · {d.className} {d.level}</small>
        </header>
        <div className="oc-key">
          <div className="oc-hp"><small>ХП</small><b>{d.hp.now}</b><span>/ {d.hp.max}</span></div>
          <div><small>КБ</small><b>{d.armorClass}</b></div>
          <div><small>ІНІЦ</small><b>{signed(d.initiative)}</b></div>
          <div><small>ШВИДК</small><b>{d.speed}</b></div>
          <div className="oc-fp"><small>СИЛА</small><b>{d.force.now}</b><span>/ {d.force.max}</span></div>
          <div><small>СЛ</small><b>{d.force.dc}</b></div>
        </div>
        <div className="oc-keys">
          <button type="button">−1 ХП</button>
          <button type="button">+1 ХП</button>
          <button type="button">Відпочинок</button>
        </div>
        <div className="oc-stage">
          <div className="oc-crawl">
            <h3>ЕПІЗОД: ХАРАКТЕРИСТИКИ</h3>
            <p>{d.abilities.map((a) => <span key={a.key} title={a.name}>{a.short} <b>{a.score}</b> ({signed(a.mod)})</span>)}</p>
            <p>{d.attacks.map((a) => <span key={a.name}>{a.name} {signed(a.toHit)}, {a.damage}.</span>)}</p>
            <p>{d.powers.map((x) => <span key={x}>{x}.</span>)}</p>
            <p><span>{d.feature.name} {d.feature.uses}/{d.feature.of}.</span> <span>Кредити: {d.credits}.</span></p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ====================== 9. power-cell ====================== */

const CELL = `
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  vec2 p = vec2(uv.x * u_res.x / u_res.y, uv.y) * 3.0;
  float t = u_time * 0.2;
  float n = fbm(p + vec2(0.0, -t));
  float arc = smoothstep(0.03, 0.0, abs(n - 0.5 - 0.1 * sin(u_time * 0.7 + p.y * 2.0)));
  float pulse = 0.5 + 0.5 * sin(u_time * 1.2);
  vec3 col = mix(vec3(0.04, 0.05, 0.07), vec3(0.08, 0.12, 0.16), n);
  col += vec3(0.1, 0.7, 1.0) * arc * (0.25 + 0.25 * pulse);
  col += vec3(0.0, 0.18, 0.3) * exp(-abs(uv.y - 0.55) * 3.0) * (0.5 + 0.5 * pulse);
  float grid = step(0.94, fract(gl_FragCoord.y / 9.0)) * 0.025;
  gl_FragColor = vec4(col + grid, 1.0);
}`;

function Tube({ label, now, max, tone }: { label: string; now: number; max: number; tone: 'hp' | 'fp' }): ReactElement {
  return (
    <div className={`pc-tubebox pc-${tone}`}>
      <div className="pc-cap" />
      <div className="pc-glass">
        <div className="pc-liquid" style={{ height: `${String(percent(now, max))}%` }} />
        <i className="pc-ticks" />
        <i className="pc-shine" />
      </div>
      <div className="pc-cap pc-base" />
      <div className="pc-read"><small>{label}</small><b>{now}</b><span>/ {max}</span></div>
    </div>
  );
}

function PowerCell({ d }: { d: D }): ReactElement {
  return (
    <div className="pc">
      <Shader frag={CELL} scale={0.6} />
      <div className="pc-body">
        <header className="pc-plate">
          <span className="pc-rivet" /><span className="pc-rivet" />
          <strong>{d.name}</strong><small>{d.className} {d.level} · {d.species}</small>
        </header>
        <div className="pc-tubes">
          <Tube label="ХП" now={d.hp.now} max={d.hp.max} tone="hp" />
          <div className="pc-side">
            <div><small>КБ</small><b>{d.armorClass}</b></div>
            <div><small>ІНІЦ</small><b>{signed(d.initiative)}</b></div>
            <div><small>ШВИДК</small><b>{d.speed}</b></div>
            <div><small>СЛ</small><b>{d.force.dc}</b></div>
          </div>
          <Tube label="СИЛА" now={d.force.now} max={d.force.max} tone="fp" />
        </div>
        <div className="pc-grate">
          {d.abilities.map((a) => (
            <div key={a.key} title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
          ))}
        </div>
        <div className="pc-plate pc-arms">
          {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b><em>{a.damage}</em></p>)}
        </div>
        <div className="pc-keys">
          <button type="button">−1 ХП</button>
          <button type="button">+1 ХП</button>
          <button type="button">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}

/* ====================== 10. mon-cala ====================== */

const MON_CALA = `
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float asp = u_res.x / u_res.y;
  vec3 col = mix(vec3(0.0, 0.10, 0.17), vec3(0.02, 0.42, 0.50), uv.y);
  float w = fbm(vec2(uv.x * 3.0 * asp, u_time * 0.1)) * 0.5;
  float ray = sin((uv.x * asp + (1.0 - uv.y) * 0.45 + w) * 9.0 - u_time * 0.5);
  float ray2 = sin((uv.x * asp + (1.0 - uv.y) * 0.45 + w) * 17.0 + u_time * 0.3);
  float beams = (smoothstep(0.1, 0.95, ray) * 0.6 + smoothstep(0.3, 1.0, ray2) * 0.4) * pow(uv.y, 1.5);
  col += vec3(0.35, 0.85, 0.8) * beams * 0.28;
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float cell = 14.0 + fi * 12.0;
    vec2 g = vec2(gl_FragCoord.x + sin(u_time * 0.6 + fi) * 6.0, gl_FragCoord.y - u_time * (14.0 + fi * 9.0)) / cell;
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5 + 0.25 * (vec2(hash(id), hash(id + 5.0)) - 0.5);
    float dot1 = step(0.55, hash(id + fi * 13.0)) * smoothstep(0.14, 0.04, length(f));
    col += vec3(0.7, 1.0, 0.95) * dot1 * (0.35 - fi * 0.1);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

function MonCala({ d }: { d: D }): ReactElement {
  return (
    <div className="mc">
      <Shader frag={MON_CALA} scale={0.7} />
      <div className="mc-body">
        <header className="mc-name"><strong>{d.name}</strong><small>{d.species} · {d.className} {d.level}</small></header>
        <div className="mc-reef">
          <div className="mc-coral mc-hp"><small>ХП</small><b>{d.hp.now}</b><span>з {d.hp.max}</span></div>
          <div className="mc-coral mc-fp"><small>СИЛА</small><b>{d.force.now}</b><span>з {d.force.max}</span></div>
        </div>
        <div className="mc-pearls">
          <div><small>КБ</small><b>{d.armorClass}</b></div>
          <div><small>ІНІЦ</small><b>{signed(d.initiative)}</b></div>
          <div><small>ШВИДК</small><b>{d.speed}</b></div>
          <div><small>СЛ</small><b>{d.force.dc}</b></div>
        </div>
        <div className="mc-polyps">
          {d.abilities.map((a) => (
            <div key={a.key} className="mc-polyp" title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
          ))}
        </div>
        <section className="mc-shell">
          {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b><em>{a.damage}</em></p>)}
          <p className="mc-feat"><span>{d.feature.name}</span><b>{d.feature.uses}/{d.feature.of}</b></p>
        </section>
        <div className="mc-keys">
          <button type="button">−1 ХП</button>
          <button type="button">+1 ХП</button>
          <button type="button">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}

/* ====================== 11. led-matrix ====================== */

const LED = `
void main() {
  vec2 px = gl_FragCoord.xy;
  float cell = u_res.x / 52.0;
  vec2 id = floor(px / cell);
  vec2 f = fract(px / cell) - 0.5;
  float dotMask = smoothstep(0.46, 0.18, length(f));
  float row = id.y / (u_res.y / cell);
  float scan = exp(-pow((fract(u_time * 0.12) * 1.3 - 0.15 - (1.0 - row)) * 7.0, 2.0));
  float live = step(0.78, hash(id + floor(u_time * 2.0) * 7.0));
  float glowAmt = 0.10 + 0.55 * scan + 0.25 * live * scan;
  vec3 amber = vec3(1.0, 0.55, 0.08);
  vec3 col = vec3(0.012, 0.008, 0.006) + amber * dotMask * glowAmt;
  col += amber * (1.0 - dotMask) * scan * 0.04;
  gl_FragColor = vec4(col, 1.0);
}`;

function LedMatrix({ d }: { d: D }): ReactElement {
  return (
    <div className="lm">
      <div className="lm-frame">
        <span className="lm-screw lm-s1" /><span className="lm-screw lm-s2" /><span className="lm-screw lm-s3" /><span className="lm-screw lm-s4" />
        <div className="lm-panel">
          <Shader frag={LED} scale={0.75} />
          <div className="lm-text">
            <div className="lm-name">{d.name}</div>
            <div className="lm-sub">{d.species} {d.className} {d.level}</div>
            <div className="lm-row lm-big">
              <span>ХП <b>{d.hp.now}</b>/{d.hp.max}</span>
              <span>КБ <b>{d.armorClass}</b></span>
            </div>
            <div className="lm-row">
              <span>СИЛА <b>{d.force.now}</b>/{d.force.max}</span>
              <span>СЛ <b>{d.force.dc}</b></span>
            </div>
            <div className="lm-row">
              <span>ІНІЦ <b>{signed(d.initiative)}</b></span>
              <span>ШВИДК <b>{d.speed}</b></span>
            </div>
            <div className="lm-abil">
              {d.abilities.map((a) => (
                <span key={a.key} title={a.name}>{a.short} <b>{a.score}</b> {signed(a.mod)}</span>
              ))}
            </div>
            <div className="lm-arms">{d.attacks.map((a) => <span key={a.name}>{a.name} {signed(a.toHit)} {a.damage}</span>)}</div>
          </div>
        </div>
        <div className="lm-keys">
          <button type="button">−1 ХП</button>
          <button type="button">+1 ХП</button>
          <button type="button">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}

/* ====================== 12. force-flow ====================== */

const FLOW = `
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  vec2 p = vec2(uv.x * u_res.x / u_res.y, uv.y) * 1.6;
  float t = u_time * 0.05;
  vec2 q = p;
  for (int i = 0; i < 4; i++) {
    float a = (noise(q * 1.3 + vec2(t, -t)) + 0.5 * noise(q * 2.6 - t)) * 6.28318;
    q += 0.22 * vec2(cos(a), sin(a));
  }
  float line = smoothstep(0.42, 0.5, abs(fract(q.y * 7.0 - q.x * 1.5 + t * 4.0) - 0.5));
  float soft = fbm(q * 1.5 + 4.0);
  vec3 col = mix(vec3(0.86, 0.80, 0.68), vec3(0.62, 0.74, 0.76), uv.y * 0.8 + soft * 0.4);
  col = mix(col, vec3(1.0, 0.96, 0.85), line * 0.55);
  col -= 0.12 * smoothstep(0.5, 1.0, length(uv - 0.5) * 1.5);
  gl_FragColor = vec4(col, 1.0);
}`;

function ForceFlow({ d }: { d: D }): ReactElement {
  return (
    <div className="ff">
      <Shader frag={FLOW} scale={0.5} />
      <div className="ff-body">
        <header className="ff-name"><strong>{d.name}</strong><small>{d.species} · {d.className} {d.level}</small></header>
        <div className="ff-hero">
          <div className="ff-disc ff-huge"><small>ХП</small><b>{d.hp.now}</b><span>з {d.hp.max}</span></div>
          <div className="ff-disc ff-mid ff-force"><small>Сила</small><b>{d.force.now}</b><span>з {d.force.max}</span></div>
        </div>
        <div className="ff-trio">
          <div className="ff-disc ff-sm"><small>КБ</small><b>{d.armorClass}</b></div>
          <div className="ff-disc ff-sm"><small>Ініц.</small><b>{signed(d.initiative)}</b></div>
          <div className="ff-disc ff-sm"><small>Швидк.</small><b>{d.speed}</b></div>
          <div className="ff-disc ff-sm"><small>СЛ</small><b>{d.force.dc}</b></div>
        </div>
        <div className="ff-stones">
          {d.abilities.map((a) => (
            <div key={a.key} className="ff-disc ff-pebble" title={a.name}><small>{a.short}</small><b>{a.score}</b><i>{signed(a.mod)}</i></div>
          ))}
        </div>
        <p className="ff-verse">
          {d.attacks.map((a) => <span key={a.name}>{a.name} {signed(a.toHit)}</span>)}
          <span>{d.feature.name} {d.feature.uses}/{d.feature.of}</span>
        </p>
        <div className="ff-keys">
          <button type="button">−1 ХП</button>
          <button type="button">+1 ХП</button>
          <button type="button">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}

/* ====================== 13. asteroids ====================== */

const ASTEROIDS = `
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float asp = u_res.x / u_res.y;
  vec2 p = vec2(uv.x * asp, uv.y);
  float sun = exp(-length((uv - vec2(0.85, 0.95)) * vec2(1.0, 0.8)) * 2.4);
  vec3 col = mix(vec3(0.01, 0.012, 0.03), vec3(0.08, 0.05, 0.07), sun);
  col += vec3(1.0, 0.7, 0.4) * sun * 0.35;
  col += step(0.994, hash(floor(gl_FragCoord.xy / 2.0))) * 0.55;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float scale = 3.0 + fi * 3.5;
    vec2 g = p * scale + vec2(u_time * (0.05 + fi * 0.07), fi * 17.0);
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float h = hash(id + fi * 3.0);
    vec2 off = (vec2(hash(id + 1.0), hash(id + 2.0)) - 0.5) * 0.4;
    vec2 q = f - off;
    float ang = atan(q.y, q.x);
    float rad = 0.16 + 0.16 * h + 0.06 * noise(vec2(ang * 2.0, h * 20.0) + id);
    float body = step(0.35, hash(id + 9.0)) * smoothstep(rad, rad - 0.03, length(q));
    vec2 toSun = normalize(vec2(0.85 * asp, 0.95) - p);
    float lit = clamp(0.5 + 2.2 * dot(q / (rad + 0.001), toSun), 0.0, 1.0);
    vec3 rock = vec3(0.10, 0.09, 0.09) + vec3(0.55, 0.40, 0.28) * lit * (0.35 + 0.65 * noise(q * 18.0 + id));
    rock *= 1.0 - 0.18 * fi;
    col = mix(col, rock, body);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

function Asteroids({ d }: { d: D }): ReactElement {
  return (
    <div className="as">
      <Shader frag={ASTEROIDS} scale={0.75} />
      <div className="as-body">
        <header className="as-plate as-head">
          <i className="as-bolt" /><i className="as-bolt" />
          <strong>{d.name}</strong>
          <small>{d.species} · {d.className} {d.level}</small>
        </header>
        <div className="as-row">
          <div className="as-plate as-hp"><small>ХП</small><b>{d.hp.now}</b><span>з {d.hp.max}</span></div>
          <div className="as-plate as-fp"><small>СИЛА</small><b>{d.force.now}</b><span>з {d.force.max}</span></div>
        </div>
        <div className="as-plate as-stats">
          <div><small>КБ</small><b>{d.armorClass}</b></div>
          <div><small>ІНІЦ</small><b>{signed(d.initiative)}</b></div>
          <div><small>ШВИДК</small><b>{d.speed}</b></div>
          <div><small>СЛ</small><b>{d.force.dc}</b></div>
        </div>
        <div className="as-six">
          {d.abilities.map((a) => (
            <div key={a.key} className="as-plate as-tile" title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
          ))}
        </div>
        <div className="as-plate as-arms">
          {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b><em>{a.damage}</em></p>)}
        </div>
        <div className="as-keys">
          <button type="button">−1 ХП</button>
          <button type="button">+1 ХП</button>
          <button type="button">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}

/* ====================== 14. maelstrom ====================== */

/** Also a backdrop of the bred looks (F-215). */
export const MAELSTROM = `
void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 c = vec2(0.5 * u_res.x, u_res.y - 0.30 * u_res.x);
  vec2 p = (px - c) / u_res.x;
  p.y *= 2.1;
  float r = length(p);
  float a = atan(p.y, p.x);
  float tw = a + 2.2 / (r + 0.12) - u_time * 0.35;
  float swirl = fbm(vec2(tw * 1.3, r * 9.0 - u_time * 0.2));
  float disc = smoothstep(0.34, 0.1, r) * smoothstep(0.03, 0.09, r);
  float fall = exp(-r * 4.0);
  vec3 hot = mix(vec3(1.0, 0.35, 0.05), vec3(1.0, 0.9, 0.6), smoothstep(0.05, 0.2, 0.2 - r + swirl * 0.1));
  vec3 col = vec3(0.01, 0.01, 0.03) + vec3(0.25, 0.08, 0.35) * fall * swirl * 0.8;
  col += hot * disc * (0.35 + 1.6 * swirl * swirl);
  float ring = exp(-pow((r - 0.075) * 55.0, 2.0));
  col += vec3(1.0, 0.8, 0.5) * ring * 0.9;
  col *= smoothstep(0.03, 0.065, r);
  col += step(0.994, hash(floor(px / 2.0))) * 0.4 * smoothstep(0.3, 0.5, r);
  gl_FragColor = vec4(col, 1.0);
}`;

function Maelstrom({ d }: { d: D }): ReactElement {
  const hp = percent(d.hp.now, d.hp.max);
  const fp = percent(d.force.now, d.force.max);
  return (
    <div className="ml">
      <Shader frag={MAELSTROM} />
      <div className="ml-body">
        <header className="ml-head"><strong>{d.name}</strong><small>{d.species} · {d.className} {d.level}</small></header>
        <div className="ml-dash">
          <div className="ml-ring" style={vars({ '--hp': `${String(hp)}%`, '--fp': `${String(fp)}%` })}>
            <div className="ml-inner">
              <small>ХП</small>
              <b>{d.hp.now}<em>/{d.hp.max}</em></b>
              <small>СИЛА</small>
              <b className="ml-fp">{d.force.now}<em>/{d.force.max}</em></b>
            </div>
          </div>
          <div className="ml-bolts">
            <div><small>КБ</small><b>{d.armorClass}</b></div>
            <div><small>ІНІЦ</small><b>{signed(d.initiative)}</b></div>
            <div><small>ШВИДК</small><b>{d.speed}</b></div>
            <div><small>СЛ</small><b>{d.force.dc}</b></div>
          </div>
        </div>
        <div className="ml-six">
          {d.abilities.map((a) => (
            <div key={a.key} className="ml-seg" title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
          ))}
        </div>
        <div className="ml-arms">
          {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b><em>{a.damage}</em></p>)}
        </div>
        <div className="ml-keys">
          <button type="button">−1 ХП</button>
          <button type="button">+1 ХП</button>
          <button type="button">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}

export const SET_D: LookVariant[] = [
  {
    id: 'star-map',
    name: 'Зоряна карта',
    idea: 'Спіральна галактика як карта сектора: характеристики — зоряні системи з виносками до табличок, а ХП, Сила й решта — у суцільній легенді внизу, як на штурманському столі.',
    borrowed: 'Shadertoy і The Book of Shaders: логарифмічна спіраль cos(2·(кут − k·ln r)) з шумом пилу й яскравим ядром. Виноски на карті — SVG-лінії з відсотковими координатами, легенда — як на картографічних сайтах з Land-book.',
    shader: true,
    View: StarMap,
  },
  {
    id: 'cantina-smoke',
    name: 'Дим кантини',
    idea: 'Теплий дим у світлі лампи, а дані — на дерев’яній барній стійці: латунні жетони, підставки під склянки й крейдяна дошка меню замість таблиці атак.',
    borrowed: 'Inigo Quilez (iquilezles.org): fBm і domain warping, що тягнуться вгору, як дим. Дерево й латунь — лише градієнти й тіні, крейдяне меню з пунктирними лідерами — прийом з SiteInspire-верстки меню.',
    shader: true,
    View: Cantina,
  },
  {
    id: 'ion-storm',
    name: 'Іонна буря',
    idea: 'Фіолетово-блакитна буря за вікном і аварійний щиток корабля: смуги небезпеки, червоні лампи, важка сталь. Лист читається як екран, що горить, поки корабель трясе.',
    borrowed: 'Shadertoy: хмари з доменного викривлення fBm та спалахи з hash(floor(t)) із експоненційним згасанням і зубчастим блискавичним проміням. Смуги — repeating-linear-gradient, лампи — radial-gradient (HUDS+GUIS, аварійні панелі).',
    shader: true,
    View: IonStorm,
  },
  {
    id: 'naboo',
    name: 'Набу',
    idea: 'Каустика води й вишукані золото-кремові рамки з арками та медальйонами, антиква замість технічного шрифту: лист королівської палати, а не кабіни.',
    borrowed: 'Shadertoy: класична водна каустика (ітеративне зсування координат і 1/довжина). Криві рамки — border-radius та clip-path, антиква — типографські пари з Typewolf; золото — багатошарові градієнти й тіні.',
    shader: true,
    View: Naboo,
  },
  {
    id: 'orbit',
    name: 'Орбіта',
    idea: 'Угорі планета з атмосферним німбом, а характеристики стоять на еліптичній орбіті довкола ХП і Сили. Лист читається як схема системи, не як таблиця.',
    borrowed: 'Shadertoy: куля за нормаллю sqrt(1−r²), дифузне світло, смуги fBm і атмосферний край pow(1−n.z, 3). Орбіта — SVG-еліпс, вузли розставлено косинусом і синусом (поради з The Book of Shaders про полярні координати).',
    shader: true,
    View: Orbit,
  },
  {
    id: 'thermal',
    name: 'Тепловізор',
    idea: 'Картинка тепловізора з прицільною сіткою: числа стоять як показники далекоміра, а ХП — гарячий об’єкт у центрі кадру.',
    borrowed: 'Палітра тепловізора з The Book of Shaders (ступінчасте змішування чорний, фіолет, помаранч, білий над fBm) і Codrops «CRT-like effect with VFX-JS» (2025): рядки розгортки. Приціл і кутові дужки — SVG.',
    shader: true,
    View: Thermal,
  },
  {
    id: 'holonet-news',
    name: 'Голонет-новини',
    idea: 'Випуск новин: рухомі смуги й боке за студійною графікою, нижня третина з іменем, біжучий рядок зі статами й червона мітка НАЖИВО.',
    borrowed: 'Мовлення з Awwwards-сайтів про медіа: нижня третина — скошена смуга через clip-path, біжучий рядок — безкінечна стрічка з двох копій. Фон — діагональні смуги й кола з fract() (Shadertoy).',
    shader: true,
    View: HolonetNews,
  },
  {
    id: 'opening-crawl',
    name: 'Титри',
    idea: 'Зоряне поле й жовтий текст, що тікає в простір у перспективі: головні числа лежать рівно вгорі, а решта листа повільно відлітає назад, як відкриття фільму.',
    borrowed: 'Codrops «Hyperspace Text» (2025) і класичний CSS 3D: perspective + rotateX на блоці, маска-градієнт на краю. Зорі — шумові комірки з мерехтінням у три шари паралаксу (Shadertoy).',
    shader: true,
    View: OpeningCrawl,
  },
  {
    id: 'power-cell',
    name: 'Енергоклітина',
    idea: 'Дві вертикальні скляні колби з рідиною: рівень — це ХП і Сила, а поверхня хитається. Між ними — прилади, довкола — промислове залізо.',
    borrowed: 'Колба — border-radius і градієнти блиску; хвиля поверхні — повторюваний radial-gradient, що зсувається (CSS-ефект з Codrops). Тло — шейдерні електричні дуги з fBm (Book of Shaders), промисловий щит — HUDS+GUIS.',
    shader: true,
    View: PowerCell,
  },
  {
    id: 'mon-cala',
    name: 'Мон-Кала',
    idea: 'Підводне світло з променями й бульбашками, а панелі — суцільні органічні корали у бірюзовому й лососевому: м’які форми замість рамок.',
    borrowed: 'Shadertoy: бог-рейс — синусоїда по косій осі, зламана шумом, плюс комірки-частинки, що пливуть угору. Органічні форми — восьмизначний border-radius з відсотками (Land-book/Recent: «бульбашкові» інтерфейси).',
    shader: true,
    View: MonCala,
  },
  {
    id: 'led-matrix',
    name: 'LED-матриця',
    idea: 'Світлодіодне табло в металевій рамі: шейдер малює сітку точок зі сканувальним променем, а текст у DOM світиться над нею, як рядок на вокзальному табло.',
    borrowed: 'Shadertoy і Codrops «CRT-like effect with VFX-JS» (2025): розбиття екрана на комірки floor(px/cell), маска точки smoothstep від відстані до центру. Рама з гвинтами — градієнти та box-shadow.',
    shader: true,
    View: LedMatrix,
  },
  {
    id: 'force-flow',
    name: 'Потік Сили',
    idea: 'Спокійні лінії течії в м’якому світлі й кам’яні диски з даними: багато повітря, нічого зайвого, лист для медитації.',
    borrowed: 'Ітерований зсув уздовж кута з шуму — дешевий аналог curl-шуму, див. Book of Shaders (потокові поля) та iquilezles.org про fBm. Кам’яні диски — radial-gradient і внутрішні тіні, вирізаний текст — text-shadow.',
    shader: true,
    View: ForceFlow,
  },
  {
    id: 'asteroids',
    name: 'Поле астероїдів',
    idea: 'Силуети астероїдів пливуть у трьох шарах із паралаксом, а дані лежать на побитих корпусних плитах: вм’ятини, підпалини, болти й трафаретні написи.',
    borrowed: 'Shadertoy: комірчасте поле — по одному каменю на клітинку, радіус з шуму від кута, підсвітка з боку сонця. Плити — conic/radial-градієнти для вм’ятин, clip-path для зрізаних кутів (HUDS+GUIS, корабельні панелі).',
    shader: true,
    View: Asteroids,
  },
  {
    id: 'maelstrom',
    name: 'Маельстрім',
    idea: 'Гравітаційна воронка з акреційним диском угорі, а під нею важка кільцева панель: ХП і Сила — дуги одного кільця, решта — стальні сегменти.',
    borrowed: 'iquilezles.org і Book of Shaders: полярний fBm зі скрутом кута a + k/(r + ε) та кільце фотонів exp(−((r−r0)·k)²). Кільцева панель — conic-gradient під маскою radial-gradient.',
    shader: true,
    View: Maelstrom,
  },
];
