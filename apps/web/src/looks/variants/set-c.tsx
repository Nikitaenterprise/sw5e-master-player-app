// Looks, set C (F-189): bento, e-ink, stained glass, preflight, seven-segment, then eight
// shader looks (Tatooine, Hoth, Mustafar, Coruscant, Kamino rain, kyber, CRT, glitch, deflector).
import type { ReactElement } from 'react';
import { percent, signed, type LookData } from '../data.js';
import { Shader } from '../shader.js';
import type { LookVariant } from '../types.js';
import './set-c.css';

const pct = (now: number, max: number): string => `${String(percent(now, max))}%`;

/* ---------- 1. Bento ---------- */
function Bento({ d }: { d: LookData }): ReactElement {
  return (
    <div className="bn">
      <div className="bn-tile bn-name">
        <small>{d.species} · {d.className} {d.level}</small>
        <strong>{d.name}</strong>
        <em>{d.archetype}</em>
      </div>
      <div className="bn-tile bn-hp">
        <span className="bn-k">ХП</span>
        <b className="bn-huge">{d.hp.now}</b>
        <span className="bn-of">з {d.hp.max}</span>
        <div className="bn-bar"><i style={{ width: pct(d.hp.now, d.hp.max) }} /></div>
        <div className="bn-btns">
          <button type="button" className="bn-btn">−1 ХП</button>
          <button type="button" className="bn-btn">+1 ХП</button>
        </div>
      </div>
      <div className="bn-tile bn-ac"><span className="bn-k">КБ</span><b>{d.armorClass}</b></div>
      <div className="bn-tile bn-init"><span className="bn-k">ІНІЦ</span><b>{signed(d.initiative)}</b></div>
      <div className="bn-tile bn-speed"><span className="bn-k">Швидк.</span><b>{d.speed}</b></div>
      <div className="bn-tile bn-dc"><span className="bn-k">СЛ (DC)</span><b>{d.force.dc}</b></div>
      <div className="bn-tile bn-force">
        <span className="bn-k">Сила (Force)</span>
        <b>{d.force.now}<small> / {d.force.max}</small></b>
        <div className="bn-bar bn-bar-blue"><i style={{ width: pct(d.force.now, d.force.max) }} /></div>
      </div>
      <div className="bn-tile bn-abil">
        {d.abilities.map((a) => (
          <div key={a.key} title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
        ))}
      </div>
      <div className="bn-tile bn-arms">
        {d.attacks.map((a) => (
          <div key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b><em>{a.damage}</em></div>
        ))}
      </div>
      <div className="bn-tile bn-feat"><span className="bn-k">{d.feature.name}</span><b>{d.feature.uses}<small> / {d.feature.of}</small></b></div>
      <div className="bn-tile bn-cash"><span className="bn-k">Кредити</span><b>{d.credits}</b></div>
      <button type="button" className="bn-tile bn-rest">Відпочинок</button>
    </div>
  );
}

/* ---------- 2. E-ink ---------- */
function EInk({ d }: { d: LookData }): ReactElement {
  const cells = Array.from({ length: d.hp.max }, (_, i) => i < d.hp.now);
  return (
    <div className="ei">
      <header className="ei-head">
        <small>{d.species} · {d.className} {d.level}</small>
        <strong>{d.name}</strong>
      </header>
      <section className="ei-hp">
        <div className="ei-line"><span>Хіти (ХП)</span><b>{d.hp.now}<small>/{d.hp.max}</small></b></div>
        <div className="ei-cells">{cells.map((on, i) => <i key={i} className={on ? 'on' : ''} />)}</div>
      </section>
      <section className="ei-trio">
        <div><span>КБ</span><b>{d.armorClass}</b></div>
        <div><span>ІНІЦ</span><b>{signed(d.initiative)}</b></div>
        <div><span>Швидк.</span><b>{d.speed}</b></div>
      </section>
      <section className="ei-abil">
        {d.abilities.map((a) => (
          <div key={a.key} title={a.name} className={a.proficient ? 'pro' : ''}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
        ))}
      </section>
      <section className="ei-force">
        <div className="ei-line"><span>Сила (Force)</span><b>{d.force.now}<small>/{d.force.max}</small></b></div>
        <p>СЛ (DC) <b>{d.force.dc}</b> · атака {signed(d.force.attack)}</p>
      </section>
      <section className="ei-list">
        {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b> {a.damage}</p>)}
        {d.skills.map((s) => <p key={s.key}><span>{s.name}</span><b>{signed(s.mod)}</b></p>)}
      </section>
      <div className="ei-keys">
        <button type="button" className="ei-key">−1 ХП</button>
        <button type="button" className="ei-key">+1 ХП</button>
        <button type="button" className="ei-key">Відпочинок</button>
      </div>
    </div>
  );
}

/* ---------- 3. Stained glass ---------- */
function Stained({ d }: { d: LookData }): ReactElement {
  const tones = ['sg-blue', 'sg-amber', 'sg-green', 'sg-amber', 'sg-green', 'sg-blue'];
  return (
    <div className="sg">
      <div className="sg-arch sg-blue">
        <small>{d.species} · {d.className} {d.level}</small>
        <strong>{d.name}</strong>
      </div>
      <div className="sg-rose sg-amber">
        <span>ХП</span>
        <b>{d.hp.now}</b>
        <em>з {d.hp.max}</em>
        <div className="sg-bar"><i style={{ width: pct(d.hp.now, d.hp.max) }} /></div>
      </div>
      <div className="sg-cell sg-green"><span>КБ</span><b>{d.armorClass}</b></div>
      <div className="sg-cell sg-blue"><span>ІНІЦ</span><b>{signed(d.initiative)}</b></div>
      <div className="sg-cell sg-amber"><span>Швидк.</span><b>{d.speed}</b></div>
      <div className="sg-cell sg-wide sg-green">
        <span>Сила (Force)</span>
        <b>{d.force.now}<small>/{d.force.max}</small></b>
        <em>СЛ (DC) {d.force.dc}</em>
      </div>
      {d.abilities.map((a, i) => (
        <div key={a.key} className={`sg-cell sg-abil ${tones[i] ?? 'sg-blue'}`} title={a.name}>
          <span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i>
        </div>
      ))}
      <div className="sg-cell sg-wide sg-blue sg-arms">
        {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span> <b>{signed(a.toHit)}</b> {a.damage}</p>)}
      </div>
      <div className="sg-btns">
        <button type="button" className="sg-btn">−1 ХП</button>
        <button type="button" className="sg-btn">+1 ХП</button>
        <button type="button" className="sg-btn">Відпочинок</button>
      </div>
    </div>
  );
}

/* ---------- 4. Preflight checklist ---------- */
function Preflight({ d }: { d: LookData }): ReactElement {
  return (
    <div className="pf">
      <div className="pf-clip" aria-hidden="true"><i /></div>
      <div className="pf-sheet">
        <h2>Передстартова перевірка</h2>
        <p className="pf-who"><em>{d.name}</em> · {d.className} {d.level}</p>
        <ul className="pf-rows">
          <li><span className="pf-box ok" />Хіти (ХП)<em>{d.hp.now} / {d.hp.max}</em></li>
          <li><span className="pf-box ok" />Клас броні (КБ)<em>{d.armorClass}</em></li>
          <li><span className="pf-box ok" />Ініціатива<em>{signed(d.initiative)}</em></li>
          <li><span className="pf-box ok" />Швидкість<em>{d.speed}</em></li>
          <li><span className="pf-box" />Сила (Force)<em>{d.force.now} / {d.force.max}</em></li>
          <li><span className="pf-box" />СЛ (DC) Сили<em>{d.force.dc}</em></li>
        </ul>
        <h3>Характеристики</h3>
        <ul className="pf-rows pf-abil">
          {d.abilities.map((a) => (
            <li key={a.key} title={a.name}><span className={`pf-box${a.proficient ? ' ok' : ''}`} />{a.short}<em>{a.score} <small>({signed(a.mod)})</small></em></li>
          ))}
        </ul>
        <h3>Озброєння</h3>
        <ul className="pf-rows">
          {d.attacks.map((a) => <li key={a.name}><span className="pf-box" />{a.name}<em>{signed(a.toHit)} · {a.damage}</em></li>)}
          <li><span className="pf-box" />{d.feature.name}<em>{d.feature.uses} / {d.feature.of}</em></li>
        </ul>
        <div className="pf-btns">
          <button type="button" className="pf-btn">−1 ХП</button>
          <button type="button" className="pf-btn">+1 ХП</button>
          <button type="button" className="pf-btn">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- 5. Seven-segment ---------- */
function Lcd({ value, className = '' }: { value: string; className?: string }): ReactElement {
  return <span className={`sv-lcd ${className}`} data-ghost={'8'.repeat(value.length)}>{value}</span>;
}

function Segments({ d }: { d: LookData }): ReactElement {
  return (
    <div className="sv">
      <div className="sv-body">
        <div className="sv-brand"><b>{d.name}</b><small>{d.className} {d.level}</small></div>
        <div className="sv-screen">
          <div className="sv-row sv-main"><span className="sv-tag">ХП</span><Lcd value={String(d.hp.now)} className="sv-big" /><span className="sv-sl">/</span><Lcd value={String(d.hp.max)} className="sv-big" /></div>
          <div className="sv-row"><span className="sv-tag">КБ</span><Lcd value={String(d.armorClass)} /><span className="sv-tag">ІНІЦ</span><Lcd value={signed(d.initiative)} /><span className="sv-tag">ШВ</span><Lcd value={String(d.speed)} /></div>
          <div className="sv-row"><span className="sv-tag">СИЛА</span><Lcd value={String(d.force.now)} /><span className="sv-sl">/</span><Lcd value={String(d.force.max)} /><span className="sv-tag">СЛ</span><Lcd value={String(d.force.dc)} /></div>
          <div className="sv-abil">
            {d.abilities.map((a) => (
              <div key={a.key} title={a.name}><span className="sv-tag">{a.short}</span><Lcd value={String(a.score)} /><i>{signed(a.mod)}</i></div>
            ))}
          </div>
          <p className="sv-arms">{d.attacks.map((a) => `${a.name} ${signed(a.toHit)}`).join(' · ')}</p>
        </div>
        <div className="sv-keys">
          <button type="button" className="sv-key">−1 ХП</button>
          <button type="button" className="sv-key">+1 ХП</button>
          <button type="button" className="sv-key sv-key-red">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- 6. Tatooine ---------- */
const TATOOINE = `
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float asp = u_res.x / u_res.y;
  float t = u_time;
  float hz = 0.36;
  float near = smoothstep(0.55, 0.0, abs(uv.y - hz));
  vec2 w = uv;
  w.x += 0.006 * near * sin(uv.y * 140.0 + t * 2.6 + noise(vec2(uv.x * 20.0, t)) * 4.0);
  w.y += 0.003 * near * sin(uv.x * 60.0 - t * 1.7);
  vec3 sky = mix(vec3(1.0, 0.80, 0.50), vec3(0.34, 0.52, 0.80), smoothstep(hz, 1.0, w.y));
  vec2 p = (w - vec2(0.5, 0.0)) * vec2(asp, 1.0);
  float d1 = length(p - vec2(-0.10, 0.52));
  float d2 = length(p - vec2(0.20, 0.44));
  sky += vec3(1.0, 0.92, 0.62) * (smoothstep(0.075, 0.068, d1) + 0.035 / (d1 * d1 * 30.0 + 0.25));
  sky += vec3(1.0, 0.68, 0.38) * (smoothstep(0.048, 0.042, d2) + 0.02 / (d2 * d2 * 30.0 + 0.25));
  vec3 col = sky;
  float l1 = 0.40 + 0.06 * sin(w.x * 4.0 + 1.0) + 0.03 * noise(vec2(w.x * 6.0, 1.0));
  float l2 = 0.31 + 0.07 * sin(w.x * 3.0 + 3.5) + 0.03 * noise(vec2(w.x * 8.0, 4.0));
  float l3 = 0.20 + 0.08 * sin(w.x * 2.2 + 0.4) + 0.025 * noise(vec2(w.x * 10.0, 9.0));
  float rip = noise(vec2(w.x * 90.0 + w.y * 20.0, w.y * 160.0));
  if (w.y < l1) col = mix(vec3(0.86, 0.60, 0.34), vec3(0.76, 0.50, 0.28), clamp((l1 - w.y) * 6.0, 0.0, 1.0)) * (0.94 + 0.08 * rip);
  if (w.y < l2) col = mix(vec3(0.78, 0.52, 0.28), vec3(0.62, 0.40, 0.22), clamp((l2 - w.y) * 6.0, 0.0, 1.0)) * (0.92 + 0.1 * rip);
  if (w.y < l3) col = mix(vec3(0.66, 0.42, 0.22), vec3(0.42, 0.26, 0.15), clamp((l3 - w.y) * 5.0, 0.0, 1.0)) * (0.92 + 0.12 * rip);
  col += vec3(0.20, 0.12, 0.04) * near * 0.5;
  gl_FragColor = vec4(col, 1.0);
}`;

function Tatooine({ d }: { d: LookData }): ReactElement {
  return (
    <div className="td">
      <div className="td-sky">
        <Shader frag={TATOOINE} />
        <div className="td-sky-in">
          <small>{d.species} · {d.className} {d.level}</small>
          <strong>{d.name}</strong>
        </div>
      </div>
      <div className="td-wall">
        <div className="td-doors">
          <div className="td-door td-door-hp"><span>ХП</span><b>{d.hp.now}</b><em>з {d.hp.max}</em></div>
          <div className="td-door"><span>КБ</span><b>{d.armorClass}</b></div>
          <div className="td-door"><span>Сила</span><b>{d.force.now}</b><em>з {d.force.max}</em></div>
        </div>
        <div className="td-slab td-trio">
          <span>Ініціатива <b>{signed(d.initiative)}</b></span>
          <span>Швидкість <b>{d.speed}</b></span>
          <span>СЛ <b>{d.force.dc}</b></span>
        </div>
        <div className="td-blocks">
          {d.abilities.map((a) => (
            <div key={a.key} className="td-block" title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
          ))}
        </div>
        <div className="td-slab td-arms">
          {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b> {a.damage}</p>)}
        </div>
        <div className="td-btns">
          <button type="button" className="td-btn">−1 ХП</button>
          <button type="button" className="td-btn">+1 ХП</button>
          <button type="button" className="td-btn">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- 7. Hoth ---------- */
const HOTH = `
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float asp = u_res.x / u_res.y;
  float t = u_time;
  vec2 p = vec2(uv.x * asp, uv.y);
  float haze = fbm(vec2(p.x * 1.4 - t * 0.35, p.y * 5.0 + t * 0.05));
  vec3 col = mix(vec3(0.34, 0.46, 0.60), vec3(0.78, 0.87, 0.95), haze * haze * 1.6);
  float flakes = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float s = 9.0 + fi * 8.0;
    vec2 q = p * s + vec2(t * (0.9 + fi * 0.5) * 1.1, t * (0.8 + fi * 0.6));
    vec2 c = floor(q);
    vec2 f = fract(q) - 0.5;
    vec2 off = (vec2(hash(c + fi), hash(c + 7.0 + fi)) - 0.5) * 0.6;
    float on = step(0.35, hash(c + 3.0 * fi));
    flakes += on * smoothstep(0.24 - fi * 0.04, 0.0, length(f - off)) * (0.9 - fi * 0.2);
  }
  col += vec3(0.95, 0.98, 1.0) * min(flakes, 1.0) * 1.0;
  gl_FragColor = vec4(col, 1.0);
}`;

function Hoth({ d }: { d: LookData }): ReactElement {
  return (
    <div className="ht">
      <Shader frag={HOTH} scale={0.6} />
      <div className="ht-body">
        <header className="ht-pad ht-head">
          <strong>{d.name}</strong>
          <span>{d.species} · {d.className} {d.level}</span>
        </header>
        <div className="ht-row">
          <div className="ht-pad ht-hp">
            <span className="ht-k">Тепло (ХП)</span>
            <b>{d.hp.now}<small> / {d.hp.max}</small></b>
            <div className="ht-bar"><i style={{ width: pct(d.hp.now, d.hp.max) }} /></div>
          </div>
          <div className="ht-pad ht-ac"><span className="ht-k">КБ</span><b>{d.armorClass}</b></div>
        </div>
        <div className="ht-pad ht-trio">
          <span>Ініц <b>{signed(d.initiative)}</b></span>
          <span>Швидк <b>{d.speed}</b></span>
          <span>Сила <b>{d.force.now}/{d.force.max}</b></span>
          <span>СЛ <b>{d.force.dc}</b></span>
        </div>
        <div className="ht-abil">
          {d.abilities.map((a) => (
            <div key={a.key} className="ht-pad ht-cell" title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
          ))}
        </div>
        <div className="ht-pad ht-arms">
          {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b> {a.damage}</p>)}
        </div>
        <div className="ht-btns">
          <button type="button" className="ht-btn">−1 ХП</button>
          <button type="button" className="ht-btn">+1 ХП</button>
          <button type="button" className="ht-btn">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- 8. Mustafar ---------- */
/** Also a backdrop of the bred looks (F-215). */
export const MUSTAFAR = `
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float asp = u_res.x / u_res.y;
  float t = u_time;
  vec2 p = vec2(uv.x * asp, uv.y) * 3.2;
  p.y += t * 0.18;
  vec2 q = vec2(fbm(p + vec2(0.0, t * 0.04)), fbm(p + vec2(5.2, 1.3)));
  float f = fbm(p + 2.2 * q);
  float ridge = abs(f - 0.52);
  float crack = 1.0 - smoothstep(0.0, 0.055, ridge);
  float halo = 1.0 - smoothstep(0.0, 0.2, ridge);
  float pulse = 0.8 + 0.3 * noise(p * 2.0 + vec2(0.0, t * 0.6));
  vec3 col = vec3(0.035, 0.022, 0.02) + vec3(0.06, 0.02, 0.0) * f;
  col += vec3(0.55, 0.10, 0.0) * halo * halo * 0.7;
  col += mix(vec3(1.0, 0.38, 0.04), vec3(1.0, 0.85, 0.35), crack * crack) * crack * pulse * 1.2;
  gl_FragColor = vec4(col, 1.0);
}`;

function Mustafar({ d }: { d: LookData }): ReactElement {
  return (
    <div className="mf">
      <Shader frag={MUSTAFAR} scale={0.6} />
      <div className="mf-body">
        <header className="mf-slab mf-head">
          <strong>{d.name}</strong>
          <span>{d.className} {d.level} · {d.background}</span>
        </header>
        <div className="mf-slab mf-hp">
          <span className="mf-k">ХП</span>
          <b>{d.hp.now}</b><em>з {d.hp.max}</em>
          <div className="mf-bar"><i style={{ width: pct(d.hp.now, d.hp.max) }} /></div>
        </div>
        <div className="mf-pair">
          <div className="mf-slab"><span className="mf-k">КБ</span><b>{d.armorClass}</b></div>
          <div className="mf-slab"><span className="mf-k">ІНІЦ</span><b>{signed(d.initiative)}</b></div>
          <div className="mf-slab"><span className="mf-k">Швидк.</span><b>{d.speed}</b></div>
        </div>
        <div className="mf-slab mf-force"><span className="mf-k">Сила</span><b>{d.force.now}<small>/{d.force.max}</small></b><span className="mf-k">СЛ {d.force.dc}</span></div>
        <div className="mf-abil">
          {d.abilities.map((a) => (
            <div key={a.key} className="mf-slab mf-cell" title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
          ))}
        </div>
        <div className="mf-slab mf-arms">
          {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b> {a.damage}</p>)}
        </div>
        <div className="mf-btns">
          <button type="button" className="mf-btn">−1 ХП</button>
          <button type="button" className="mf-btn">+1 ХП</button>
          <button type="button" className="mf-btn">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- 9. Coruscant ---------- */
const CORUSCANT = `
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float asp = u_res.x / u_res.y;
  float t = u_time;
  vec3 col = mix(vec3(0.20, 0.10, 0.20), vec3(0.015, 0.025, 0.08), smoothstep(0.1, 0.9, uv.y));
  float cell = floor(uv.x * asp * 18.0);
  float h = 0.10 + 0.20 * hash(vec2(cell, 3.0));
  if (uv.y < h) {
    col = vec3(0.01, 0.012, 0.025);
    vec2 g = vec2(uv.x * asp * 90.0, uv.y * 70.0);
    float lit = step(0.62, hash(floor(g) + cell));
    vec2 f = fract(g);
    col += vec3(1.0, 0.78, 0.4) * lit * step(0.25, f.x) * step(f.x, 0.75) * step(0.3, f.y) * step(f.y, 0.7) * 0.8;
  }
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float y0 = 0.40 + fi * 0.10;
    float dir = mod(fi, 2.0) < 1.0 ? 1.0 : -1.0;
    float dy = abs(uv.y - y0 - 0.012 * sin(uv.x * 3.0 + fi * 2.0));
    float line = smoothstep(0.008, 0.0, dy);
    float s = fract(uv.x * (1.6 + fi * 0.25) - dir * t * (0.08 + fi * 0.025) + fi * 0.37);
    float dash = smoothstep(0.0, 0.5, s) * smoothstep(0.62, 0.5, s);
    vec3 lc = mod(fi, 3.0) < 1.0 ? vec3(1.0, 0.85, 0.5) : (mod(fi, 3.0) < 2.0 ? vec3(1.0, 0.95, 0.9) : vec3(1.0, 0.3, 0.2));
    col += lc * line * dash * 1.3 + lc * smoothstep(0.03, 0.0, dy) * dash * 0.12;
  }
  gl_FragColor = vec4(col, 1.0);
}`;

function Coruscant({ d }: { d: LookData }): ReactElement {
  return (
    <div className="cs">
      <div className="cs-view">
        <Shader frag={CORUSCANT} scale={0.75} />
        <div className="cs-view-in">
          <small>{d.species} · {d.className} {d.level}</small>
          <strong>{d.name}</strong>
        </div>
        <div className="cs-rail" aria-hidden="true" />
      </div>
      <div className="cs-facade">
        <div className="cs-strip cs-strip-hp">
          <span>Хіти (ХП)</span>
          <b>{d.hp.now}<small> / {d.hp.max}</small></b>
          <div className="cs-bar"><i style={{ width: pct(d.hp.now, d.hp.max) }} /></div>
        </div>
        <div className="cs-strip"><span>Клас броні (КБ)</span><b>{d.armorClass}</b></div>
        <div className="cs-strip"><span>Ініціатива</span><b>{signed(d.initiative)}</b></div>
        <div className="cs-strip"><span>Швидкість</span><b>{d.speed}</b></div>
        <div className="cs-strip cs-dim"><span>Сила (Force) · СЛ {d.force.dc}</span><b>{d.force.now}<small> / {d.force.max}</small></b></div>
        <div className="cs-abil">
          {d.abilities.map((a) => (
            <div key={a.key} className="cs-win" title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
          ))}
        </div>
        {d.attacks.map((a) => <div key={a.name} className="cs-strip cs-dim"><span>{a.name}</span><b>{signed(a.toHit)}<small> {a.damage}</small></b></div>)}
        <div className="cs-btns">
          <button type="button" className="cs-btn">−1 ХП</button>
          <button type="button" className="cs-btn">+1 ХП</button>
          <button type="button" className="cs-btn">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- 10. Kamino rain ---------- */
const KAMINO = `
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float asp = u_res.x / u_res.y;
  float t = u_time;
  vec3 col = mix(vec3(0.55, 0.65, 0.74), vec3(0.80, 0.86, 0.91), uv.y);
  col -= 0.06 * fbm(vec2(uv.x * asp * 2.0, uv.y * 1.2 + t * 0.02));
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float k = 10.0 + fi * 9.0;
    float x = uv.x * asp * k;
    float id = floor(x);
    float jitter = (hash(vec2(id, fi + 5.0)) - 0.5) * 0.5;
    float dx = abs(fract(x) - 0.5 - jitter);
    float sp = 0.25 + hash(vec2(id, fi)) * 0.35 + fi * 0.08;
    float y = fract(uv.y * 0.45 + t * sp + hash(vec2(id, fi + 9.0)));
    float streak = smoothstep(0.05 - fi * 0.01, 0.0, dx) * smoothstep(0.0, 0.012, y) * exp(-y * 14.0);
    float bead = smoothstep(0.11, 0.0, length(vec2(dx, (y - 0.012) * 5.0)));
    col += vec3(0.95, 0.98, 1.0) * (streak * 0.9 + bead * 0.8) * (1.0 - fi * 0.2);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

function Kamino({ d }: { d: LookData }): ReactElement {
  return (
    <div className="km">
      <Shader frag={KAMINO} scale={0.6} />
      <div className="km-body">
        <header className="km-card km-head">
          <strong>{d.name}</strong>
          <span>{d.species} · {d.className} {d.level}</span>
        </header>
        <div className="km-card km-hp">
          <span className="km-k">ХП</span>
          <b>{d.hp.now}</b><em>з {d.hp.max}</em>
          <div className="km-bar"><i style={{ width: pct(d.hp.now, d.hp.max) }} /></div>
        </div>
        <div className="km-trio">
          <div className="km-card"><span className="km-k">КБ</span><b>{d.armorClass}</b></div>
          <div className="km-card"><span className="km-k">ІНІЦ</span><b>{signed(d.initiative)}</b></div>
          <div className="km-card"><span className="km-k">Швидк.</span><b>{d.speed}</b></div>
        </div>
        <div className="km-card km-force"><span className="km-k">Сила (Force)</span><b>{d.force.now}<small> / {d.force.max}</small></b><span className="km-k">СЛ (DC) {d.force.dc}</span></div>
        <div className="km-card km-abil">
          {d.abilities.map((a) => (
            <div key={a.key} title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
          ))}
        </div>
        <div className="km-card km-arms">
          {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b> {a.damage}</p>)}
        </div>
        <div className="km-btns">
          <button type="button" className="km-btn">−1 ХП</button>
          <button type="button" className="km-btn">+1 ХП</button>
          <button type="button" className="km-btn">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- 11. Kyber ---------- */
const KYBER = `
void main() {
  vec2 p = (gl_FragCoord.xy - vec2(0.5 * u_res.x, 0.58 * u_res.y)) / u_res.y * 1.45;
  float t = u_time;
  vec3 tint = vec3(0.22, 0.62, 1.0);
  float r = length(p);
  vec3 col = vec3(0.02, 0.01, 0.04) + tint * 0.28 * exp(-r * 3.2) + vec3(0.5, 0.1, 0.7) * 0.10 * exp(-r * 5.0);
  vec2 c = rot(sin(t * 0.35) * 0.07 + 0.12) * (p - vec2(0.0, -0.01));
  float lim = 0.17;
  float body = abs(c.x) / lim + max(abs(c.y) - 0.15, 0.0) / 0.26;
  if (body < 1.0) {
    float strip = floor((c.x / lim + 1.0) * 1.5);
    float up = step(0.0, c.y);
    float id = strip + up * 5.0;
    float fb = 0.35 + 0.45 * hash(vec2(id, 2.0));
    float bands = sin((c.x * 5.0 + c.y * 9.0) * 11.0 + id * 2.3 + t * 0.9) * 0.5 + 0.5;
    float bands2 = sin((c.y * 6.0 - c.x * 8.0) * 17.0 - id * 1.7 - t * 0.6) * 0.5 + 0.5;
    vec3 fc = tint * fb * (0.55 + 0.7 * bands) + vec3(0.9, 0.3, 0.9) * 0.18 * bands2 * bands2 + vec3(0.7, 0.9, 1.0) * pow(bands, 6.0) * 0.5;
    fc += tint * 1.1 * exp(-length(c) * 7.0);
    float seam = smoothstep(0.012, 0.0, abs(fract((c.x / lim + 1.0) * 1.5) - 0.0)) + smoothstep(0.012, 0.0, abs(fract((c.x / lim + 1.0) * 1.5) - 1.0));
    float rim = smoothstep(0.84, 1.0, body);
    col = fc * (1.0 - 0.7 * seam) + vec3(0.8, 0.95, 1.0) * rim * 0.45;
  }
  float sp = step(0.995, hash(floor(gl_FragCoord.xy / 3.0) + floor(t * 2.0)));
  col += sp * tint * 0.6 * exp(-r * 2.0);
  gl_FragColor = vec4(col, 1.0);
}`;

function Kyber({ d }: { d: LookData }): ReactElement {
  return (
    <div className="ky">
      <div className="ky-hero">
        <Shader frag={KYBER} scale={0.75} />
        <div className="ky-hero-in">
          <strong>{d.name}</strong>
          <small>{d.className} {d.level} · {d.archetype}</small>
        </div>
      </div>
      <div className="ky-case">
        <div className="ky-main">
          <div className="ky-well ky-hp"><span>ХП</span><b>{d.hp.now}</b><em>з {d.hp.max}</em></div>
          <div className="ky-well"><span>КБ</span><b>{d.armorClass}</b></div>
          <div className="ky-well"><span>Сила</span><b>{d.force.now}</b><em>з {d.force.max}</em></div>
        </div>
        <div className="ky-well ky-line">
          <span>Ініц <b>{signed(d.initiative)}</b></span>
          <span>Швидк <b>{d.speed}</b></span>
          <span>СЛ <b>{d.force.dc}</b></span>
        </div>
        <div className="ky-gems">
          {d.abilities.map((a) => (
            <div key={a.key} className="ky-gem" title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
          ))}
        </div>
        <div className="ky-well ky-arms">
          {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b> {a.damage}</p>)}
        </div>
        <div className="ky-btns">
          <button type="button" className="ky-btn">−1 ХП</button>
          <button type="button" className="ky-btn">+1 ХП</button>
          <button type="button" className="ky-btn">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- 12. CRT ---------- */
const CRT = `
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float t = u_time;
  float scan = 0.55 + 0.45 * sin(gl_FragCoord.y * 2.4);
  vec2 q = uv * (1.0 - uv);
  float vig = pow(clamp(q.x * q.y * 16.0, 0.0, 1.0), 0.35);
  float roll = smoothstep(0.08, 0.0, abs(fract(uv.y * 0.8 - t * 0.07) - 0.5)) * 0.06;
  float flick = 0.93 + 0.07 * noise(vec2(t * 17.0, 3.0));
  float grain = hash(gl_FragCoord.xy + fract(t) * 37.0) * 0.04;
  vec3 phos = vec3(0.05, 0.55, 0.18);
  vec3 col = vec3(0.01, 0.035, 0.015) + phos * (0.16 * vig + roll) * scan;
  col = (col + grain * phos) * flick * (0.45 + 0.55 * vig);
  gl_FragColor = vec4(col, 1.0);
}`;

function Crt({ d }: { d: LookData }): ReactElement {
  const blocks = 20;
  const filled = Math.round((d.hp.now / d.hp.max) * blocks);
  return (
    <div className="ct">
      <div className="ct-bezel">
        <div className="ct-screen">
          <Shader frag={CRT} scale={0.75} />
          <div className="ct-text">
            <p className="ct-dim">HOLOTABLE v1 &gt; лист персонажа</p>
            <h2>{d.name}</h2>
            <p>{d.species} · {d.className} {d.level}</p>
            <p className="ct-hp">ХП <b>{d.hp.now}</b>/{d.hp.max} [{'█'.repeat(filled)}{'░'.repeat(blocks - filled)}]</p>
            <p>КБ <b>{d.armorClass}</b> ІНІЦ <b>{signed(d.initiative)}</b> ШВ <b>{d.speed}</b></p>
            <p>СИЛА <b>{d.force.now}</b>/{d.force.max} СЛ <b>{d.force.dc}</b></p>
            <div className="ct-abil">
              {d.abilities.map((a) => <span key={a.key} title={a.name}>{a.short} <b>{a.score}</b> {signed(a.mod)}</span>)}
            </div>
            {d.attacks.map((a) => <p key={a.name} className="ct-arm">&gt; {a.name} <b>{signed(a.toHit)}</b> {a.damage}</p>)}
            <p className="ct-cursor">&gt; <i /></p>
          </div>
        </div>
        <div className="ct-panel">
          <button type="button" className="ct-key">−1 ХП</button>
          <button type="button" className="ct-key">+1 ХП</button>
          <button type="button" className="ct-key">Відпочинок</button>
          <i className="ct-led" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}

/* ---------- 13. Intercepted transmission ---------- */
const GLITCH = `
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float asp = u_res.x / u_res.y;
  float t = u_time;
  float tt = floor(t * 7.0);
  float row = floor(uv.y * 26.0);
  float act = step(0.84, hash(vec2(row, tt)));
  float shift = (hash(vec2(row, tt + 3.0)) - 0.5) * 0.35 * act;
  float x = uv.x + shift;
  float blk = step(0.55, hash(vec2(floor(x * 9.0), row + tt)));
  vec3 col = vec3(0.025, 0.0, 0.0);
  col += vec3(0.8, 0.02, 0.04) * act * blk * 0.7;
  col += vec3(0.0, 0.55, 0.65) * act * (1.0 - blk) * step(0.7, hash(vec2(floor(x * 14.0 + 3.0), row))) * 0.35;
  float burst = step(0.9, hash(vec2(tt, 11.0)));
  float stat = hash(floor(vec2(x * asp * 160.0, uv.y * u_res.y * 0.5)) + tt);
  col += vec3(stat) * (0.05 + burst * 0.28);
  col *= 0.8 + 0.2 * sin(gl_FragCoord.y * 1.6);
  float sweep = smoothstep(0.03, 0.0, abs(fract(uv.y - t * 0.15) - 0.5)) * 0.08;
  col += vec3(0.7, 0.05, 0.05) * sweep;
  gl_FragColor = vec4(col, 1.0);
}`;

function Glitch({ d }: { d: LookData }): ReactElement {
  return (
    <div className="gl">
      <Shader frag={GLITCH} scale={0.6} />
      <div className="gl-body">
        <div className="gl-bar"><span className="gl-rec">● ПЕРЕХОПЛЕННЯ</span><span>{d.species} · {d.className} {d.level}</span></div>
        <h2 className="gl-name" data-text={d.name}>{d.name}</h2>
        <div className="gl-hp">
          <span>ХП</span><b>{d.hp.now}</b><em>/ {d.hp.max}</em>
          <div className="gl-meter"><i style={{ width: pct(d.hp.now, d.hp.max) }} /></div>
        </div>
        <div className="gl-trio">
          <div><span>КБ</span><b>{d.armorClass}</b></div>
          <div><span>ІНІЦ</span><b>{signed(d.initiative)}</b></div>
          <div><span>ШВИДК</span><b>{d.speed}</b></div>
        </div>
        <div className="gl-force"><span>СИЛА</span><b>{d.force.now}<small>/{d.force.max}</small></b><span>СЛ</span><b>{d.force.dc}</b></div>
        <div className="gl-abil">
          {d.abilities.map((a) => (
            <div key={a.key} title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
          ))}
        </div>
        <div className="gl-arms">
          {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b> {a.damage}</p>)}
        </div>
        <div className="gl-btns">
          <button type="button" className="gl-btn">−1 ХП</button>
          <button type="button" className="gl-btn">+1 ХП</button>
          <button type="button" className="gl-btn gl-white">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- 14. Deflector shield ---------- */
const DEFLECTOR = `
vec4 hexg(vec2 p) {
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(p, r) - h;
  vec2 b = mod(p - h, r) - h;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  return vec4(g, p - g);
}
float hexd(vec2 p) { p = abs(p); return max(dot(p, vec2(0.5, 0.8660254)), p.x); }
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float asp = u_res.x / u_res.y;
  float t = u_time;
  vec2 p = vec2(uv.x * asp, uv.y) * 7.0;
  vec4 hx = hexg(p);
  float edge = 0.5 - hexd(hx.xy);
  float line = smoothstep(0.07, 0.0, edge);
  float wave = sin(length(hx.zw - vec2(asp * 3.5, 3.5)) * 0.9 - t * 2.4) * 0.5 + 0.5;
  float cellOn = pow(wave, 5.0) * (0.5 + 0.5 * hash(hx.zw));
  float sweep = smoothstep(0.35, 0.0, abs(uv.y - fract(t * 0.12)));
  vec3 col = mix(vec3(0.01, 0.05, 0.12), vec3(0.02, 0.10, 0.22), uv.y);
  col += vec3(0.15, 0.75, 1.0) * line * (0.30 + 0.9 * wave + sweep * 0.6);
  col += vec3(0.05, 0.35, 0.65) * cellOn * 0.6;
  gl_FragColor = vec4(col, 1.0);
}`;

function Deflector({ d }: { d: LookData }): ReactElement {
  const level = percent(d.hp.now, d.hp.max);
  const segments = Array.from({ length: d.hp.max }, (_, i) => i < d.hp.now);
  return (
    <div className="df">
      <Shader frag={DEFLECTOR} scale={0.6} />
      <div className="df-body">
        <div className="df-core">
          <i className="df-rivet df-r1" /><i className="df-rivet df-r2" /><i className="df-rivet df-r3" /><i className="df-rivet df-r4" />
          <header className="df-head">
            <strong>{d.name}</strong>
            <span>{d.species} · {d.className} {d.level}</span>
          </header>
          <div className="df-shield">
            <span className="df-k">Цілісність щита (ХП)</span>
            <div className="df-read"><b>{d.hp.now}</b><em>з {d.hp.max}</em><u>{String(level)}%</u></div>
            <div className="df-segs">{segments.map((on, i) => <i key={i} className={on ? 'on' : ''} />)}</div>
          </div>
          <div className="df-trio">
            <div><span>КБ</span><b>{d.armorClass}</b></div>
            <div><span>ІНІЦ</span><b>{signed(d.initiative)}</b></div>
            <div><span>ШВИДК</span><b>{d.speed}</b></div>
          </div>
          <div className="df-force"><span>Сила (Force)</span><b>{d.force.now}<small>/{d.force.max}</small></b><span>СЛ (DC)</span><b>{d.force.dc}</b></div>
          <div className="df-abil">
            {d.abilities.map((a) => (
              <div key={a.key} title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
            ))}
          </div>
          <div className="df-arms">
            {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b> {a.damage}</p>)}
          </div>
          <div className="df-btns">
            <button type="button" className="df-btn">−1 ХП</button>
            <button type="button" className="df-btn">+1 ХП</button>
            <button type="button" className="df-btn">Відпочинок</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export const SET_C: LookVariant[] = [
  {
    id: 'bento',
    name: 'Бенто',
    idea: 'Лист розкладено щільними кольоровими плитками різного розміру: ХП займають квадрат 2×2, КБ та інше — по одній клітинці, здібності — широка смуга. Повстанський оранжевий проти імперського сірого — Зоряні війни через колір, а не через декор.',
    borrowed: 'Land-book і Lapa Ninja: bento-сітки у промо-сторінках продуктів — CSS Grid з grid-column/grid-row span, глухі заливки, великі радіуси. Mobbin: плитки-віджети на екранах мобільних застосунків, де число важливіше за підпис.',
    shader: false,
    View: Bento,
  },
  {
    id: 'e-ink',
    name: 'Е-чорнило',
    idea: 'Папір читалки: лише відтінки сірого, товсті чорні лінії, точковий растр замість градієнтів. Хіти — клітинки, зафарбовані шашкою, тож шкала читається без кольору. Спокійний датапад, який не світиться в очі.',
    borrowed: 'Minimal Gallery і SiteInspire: монохромні типографічні сторінки з товстими лініями. Растр і шашка — CSS radial-gradient та conic-gradient з малим background-size, як ditherінг на екранах електронного паперу.',
    shader: false,
    View: EInk,
  },
  {
    id: 'stained-glass',
    name: 'Вітраж',
    idea: 'Вікно храму: товсті темні свинцеві лінії ділять кольорове скло на клітинки — синє, бурштинове, зелене. Шапка закінчується стрілчастою аркою, ХП сяють у круглій розеті. Джедайський храм, що світиться зсередини.',
    borrowed: 'Codrops / tympanus.net: CSS-фігури через clip-path (стрілчаста арка — polygon). Свинець — це просвіт між клітинками сітки з темним тлом, скло — градієнт зі світлим серцем і внутрішньою темною кромкою, як у вітражних CSS-демо.',
    shader: false,
    View: Stained,
  },
  {
    id: 'preflight',
    name: 'Чекліст',
    idea: 'Передстартовий список пілота на планшеті з металевим затискачем. Рядки з клітинками й крапковим провідником, значення виведено курсивом Georgia, як вписане від руки. Кожен прилад перед вильотом відмічено галочкою.',
    borrowed: 'SiteInspire та Typewolf: редакційна пара — рубаний заголовок із засічним курсивом для значень. Лінійований папір — repeating-linear-gradient, затискач — металевий градієнт із тінню, провідник рядка — border-bottom: dotted.',
    shader: false,
    View: Preflight,
  },
  {
    id: 'seven-segment',
    name: 'Сегменти',
    idea: 'Калькулятор з сіро-зеленим рідкокристалічним екраном: числа товстими цифрами, а під ними ледь видно вимкнені сегменти «88». Гумові кнопки внизу тиснуться з тінню. Дроїдський прилад, а не веб-форма.',
    borrowed: 'UI Garage і Collect UI: компоненти-калькулятори та лічильники. Прихований «привид» вимкнених сегментів — псевдоелемент ::before з content: attr(data-ghost), тому він не потрапляє в текст; цифри — JetBrains Mono 800.',
    shader: false,
    View: Segments,
  },
  {
    id: 'tatooine',
    name: 'Татуїн',
    idea: 'Над листом два сонця й дюни, що тремтять від спеки; самі дані висічено в піщаній глині — склепінні дверні ніші, теплий беж і внутрішні тіні. Глуха, важка стіна, а не скло.',
    borrowed: 'Shadertoy: шарами дюн із шуму та спотворення координат синусом, що росте до горизонту — марево. iquilezles.org: обʼєкт — світлий диск плюс 1/(d²) для сяйва. Ніші — border-radius арки й inset box-shadow.',
    shader: true,
    View: Tatooine,
  },
  {
    id: 'hoth',
    name: 'Гот',
    idea: 'Хуртовина за стіною бази: шейдер несе снігопад у три шари й каламутну заметіль. Дані лежать на непрозорих утеплених панелях зі стібками й заклепками, холодні блакитні акценти. Жодного скла.',
    borrowed: 'The Book of Shaders: комірчаста решітка (floor/fract) зі зсувом за часом дає падаючі пластівці різної глибини, fBm, розтягнутий по горизонталі — поземок. Стібки — border: dashed, стьобаний фон — repeating-linear-gradient.',
    shader: true,
    View: Hoth,
  },
  {
    id: 'mustafar',
    name: 'Мустафар',
    idea: 'Під листом тече лава: яскраво-оранжеві тріщини в чорній кірці. Дані висічено на плитах чорного базальту з обрізаними кутами, краї світяться вугіллям. Все важке, гаряче й непрозоре.',
    borrowed: 'iquilezles.org, «Domain warping»: fBm, що спотворює сам себе, і лінія |f − 0.5| як тріщина з ореолом — класичний шейдер лави. Плити — clip-path з зрізаними кутами, світіння краю — border і inset box-shadow, не blur-скло.',
    shader: true,
    View: Mustafar,
  },
  {
    id: 'coruscant',
    name: 'Корусант',
    idea: 'Нічне місто: потоки вогнів повітряного руху й вікна небосхилу. Дані лежать на гладкому темному металевому фасаді зі світними віконними смугами, а над ними — поручні балкона.',
    borrowed: 'Codrops, «High-speed Light Trails in Three.js» (2019): смуги світла з головою й хвостом, що рухаються лініями з різною швидкістю — тут у 2D-шейдері. Вікна міста — клітинки з hash. Фасад — металеві градієнти й світні рядки.',
    shader: true,
    View: Coruscant,
  },
  {
    id: 'kamino-rain',
    name: 'Камінський дощ',
    idea: 'Дощ стікає по вікну платформи: довгі краплі зі світлою голівкою на сірому тлі. Перед ним — чисті світлі непрозорі заокруглені панелі, мінімум прикрас. Спокійно, стерильно, як у клонувальних лабораторіях.',
    borrowed: 'Shadertoy: шейдер дощу на склі — колонки з випадковою швидкістю й зсувом, хвіст як експонента від відстані до краплі. Minimal Gallery: світлі заокруглені картки з тонкою тінню та великим повітрям.',
    shader: true,
    View: Kamino,
  },
  {
    id: 'kyber',
    name: 'Кайбер',
    idea: 'У центрі — гранений кристал з внутрішнім сяйвом і смугами заломлення, що ледь рухаються. Дані лежать у темному оксамитовому футлярі: поглиблені комірки, золотий кант, самоцвіти для характеристик.',
    borrowed: 'The Book of Shaders: SDF-подібна форма (шестигранник із загостренням), грані — окремі зони з hash-яскравістю, смуги заломлення — sin уздовж косої осі. Футляр: inset-тіні та radial-gradient, як у UI Garage-картках з поглибленнями.',
    shader: true,
    View: Kyber,
  },
  {
    id: 'crt',
    name: 'ЕЛТ-монітор',
    idea: 'Старий моніторний ящик: товстий пластиковий корпус, заокруглений екран, зелений люмінофор і рядки розгортки. Кнопки — масивні пластикові клавіші під екраном, їх видно й тисне пальцем.',
    borrowed: 'Codrops, «CRT-like effect with VFX-JS» (2025): розгортка sin за gl_FragCoord.y, віньєтка з q.x·q.y, мерехтіння шумом у часі. HUDS+GUIS, «Мандалорець» S2: ретро-інтерфейс на ретро-залізі — текст у зеленому свіченні.',
    shader: true,
    View: Crt,
  },
  {
    id: 'glitch',
    name: 'Перехоплена передача',
    idea: 'Розвідувальне перехоплення: горизонтальні смуги збою, розщеплення RGB і сплески статики за суворою чорно-червоною версткою. Великі червоні числа, білі підписи, смуга «REC». Імперська пропаганда, зламана повстанцями.',
    borrowed: 'Shadertoy: глітч за рядками — hash(рядок, крок часу) вирішує, чи зсунуто смугу й на скільки; Codrops-демо RGB-split. HUDS+GUIS, Andor S2: холодні імперські екрани стеження — тут розщеплення зроблено в шейдері та text-shadow.',
    shader: true,
    View: Glitch,
  },
  {
    id: 'deflector',
    name: 'Дефлекторний щит',
    idea: 'Шестикутний щит мерехтить навколо броньованого ядра: ХП показано як цілісність щита — сегментами й відсотком. Ядро — суцільна металева плита на заклепках, тож щит видно, а читається все на металі.',
    borrowed: 'The Book of Shaders: шестикутна решітка (два зсунуті mod, вибір ближчого центру), відстань до краю комірки дає лінію, хвиля sin від центру підсвічує комірки. Ядро — gradient-метал, товсті border і заклепки radial-gradient.',
    shader: true,
    View: Deflector,
  },
];
