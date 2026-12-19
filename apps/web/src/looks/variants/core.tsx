// The four looks the owner has already seen in the first drafts (F-189): Cockpit and Liquid
// Glass, which he liked, the Hologram, and the Nebula — the shader that taught that a
// beautiful background does not cure flat surfaces.
import type { ReactElement } from 'react';
import { percent, signed, type LookData } from '../data.js';
import { Shader } from '../shader.js';
import type { LookVariant } from '../types.js';
import './core.css';

/** A round instrument: ticks, a needle at now/max, the number in a window. */
function Gauge({ label, now, max, unit }: { label: string; now: number; max: number; unit: string }): ReactElement {
  const turn = -120 + 240 * (now / max);
  return (
    <figure className="ck-gauge">
      <svg viewBox="-50 -50 100 100" role="img" aria-label={`${label}: ${String(now)} з ${String(max)}`}>
        <circle r="47" className="ck-bezel" />
        <circle r="41" className="ck-face" />
        {Array.from({ length: 13 }, (_, i) => (
          <line key={i} y1="-38" y2={i % 3 === 0 ? '-31' : '-34'} className="ck-tick" transform={`rotate(${String(-120 + i * 20)})`} />
        ))}
        <path d="M 26.6 -26.6 A 37.6 37.6 0 0 1 37.6 0" className="ck-red" transform="rotate(-30)" />
        <line y1="6" y2="-34" className="ck-needle" transform={`rotate(${String(turn)})`} />
        <circle r="4" className="ck-hub" />
      </svg>
      <figcaption>
        <span className="ck-gauge-label">{label}</span>
        <span className="ck-window"><b>{now}</b>/{max}</span>
        <span className="ck-unit">{unit}</span>
      </figcaption>
    </figure>
  );
}

function Cockpit({ d }: { d: LookData }): ReactElement {
  return (
    <div className="ck">
      <div className="ck-plate ck-name">
        <span className="ck-rivet" /><span className="ck-rivet" />
        <strong>{d.name}</strong>
        <small>{d.species} · {d.className} {d.level} · {d.archetype}</small>
      </div>
      <div className="ck-gauges">
        <Gauge label="ХП" now={d.hp.now} max={d.hp.max} unit="хіти" />
        <Gauge label="СИЛА" now={d.force.now} max={d.force.max} unit="поінти" />
      </div>
      <div className="ck-row">
        <div className="ck-readout"><span>КБ</span><b>{d.armorClass}</b></div>
        <div className="ck-readout"><span>ІНІЦ</span><b>{signed(d.initiative)}</b></div>
        <div className="ck-readout"><span>ШВИДК</span><b>{d.speed}</b></div>
        <div className="ck-readout"><span>СЛ (DC)</span><b>{d.force.dc}</b></div>
      </div>
      <div className="ck-drums">
        {d.abilities.map((a) => (
          <div key={a.key} className="ck-drum" title={a.name}>
            <span>{a.short}</span>
            <b>{a.score}</b>
            <i>{signed(a.mod)}</i>
          </div>
        ))}
      </div>
      <div className="ck-plate ck-arms">
        <span className="ck-stencil">ОЗБРОЄННЯ</span>
        {d.attacks.map((a) => (
          <div key={a.name} className="ck-arm"><span>{a.name}</span><b>{signed(a.toHit)}</b><em>{a.damage}</em></div>
        ))}
      </div>
      <div className="ck-switches">
        <button type="button" className="ck-switch"><span className="ck-guard" />−1 ХП</button>
        <button type="button" className="ck-switch"><span className="ck-guard" />+1 ХП</button>
        <button type="button" className="ck-switch ck-amber"><span className="ck-guard" />{d.feature.name} {d.feature.uses}/{d.feature.of}</button>
      </div>
    </div>
  );
}

/** Chromium refracts through an SVG filter; WebKit cannot (bug 245510) and keeps blur and shine.
 * Also used by the bred looks' glass (F-215). */
export function refracts(): boolean {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  return /Chrome\//.test(ua) && !/iPhone|iPad|CriOS|FxiOS|EdgiOS/.test(ua);
}

function LiquidGlass({ d }: { d: LookData }): ReactElement {
  return (
    <div className={`lg${refracts() ? ' lg-refract' : ''}`}>
      <svg className="lg-defs" aria-hidden="true" width="0" height="0">
        <filter id="lk-lg-refract" x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.008 0.012" numOctaves="2" seed="7" result="map" />
          <feGaussianBlur in="map" stdDeviation="3" result="soft" />
          <feDisplacementMap in="SourceGraphic" in2="soft" scale="46" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
      <div className="lg-scene" aria-hidden="true">
        <span className="lg-word">HOLOTABLE</span>
        <span className="lg-ring" />
        <span className="lg-bar lg-bar-1" /><span className="lg-bar lg-bar-2" /><span className="lg-bar lg-bar-3" />
      </div>
      <div className="lg-pane lg-head">
        <strong>{d.name}</strong>
        <small>{d.className} {d.level} · {d.archetype}</small>
      </div>
      <div className="lg-pane lg-vitals">
        <div className="lg-big"><b>{d.hp.now}</b><span>/ {d.hp.max} ХП</span></div>
        <div className="lg-meter"><i style={{ width: `${String(percent(d.hp.now, d.hp.max))}%` }} /></div>
        <div className="lg-trio">
          <span>КБ <b>{d.armorClass}</b></span>
          <span>Ініціатива <b>{signed(d.initiative)}</b></span>
          <span>Швидкість <b>{d.speed}</b></span>
        </div>
      </div>
      <div className="lg-pane lg-abilities">
        {d.abilities.map((a) => (
          <div key={a.key} title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
        ))}
      </div>
      <div className="lg-pane lg-force">
        <span>Сила</span><b>{d.force.now}<small>/{d.force.max}</small></b><span>СЛ {d.force.dc}</span>
      </div>
      <div className="lg-pane lg-attack">
        {d.attacks.map((a) => <div key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b><em>{a.damage}</em></div>)}
      </div>
      <div className="lg-buttons">
        <button type="button" className="lg-pill">−1 ХП</button>
        <button type="button" className="lg-pill">+1 ХП</button>
        <button type="button" className="lg-pill lg-pill-wide">Відпочинок</button>
      </div>
    </div>
  );
}

const HOLOGRAM = `
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float t = u_time;
  float x = uv.x - 0.5;
  float cone = smoothstep(1.0, 0.0, abs(x) / (0.06 + uv.y * 0.75)) * (1.0 - uv.y * 0.55);
  float scan = 0.7 + 0.3 * sin(gl_FragCoord.y * 1.4 - t * 5.0);
  float roll = smoothstep(0.06, 0.0, abs(fract(uv.y * 0.6 - t * 0.12) - 0.5));
  float flicker = 0.8 + 0.2 * noise(vec2(t * 9.0, 1.0));
  float grain = hash(gl_FragCoord.xy + fract(t) * 91.0);
  float base = smoothstep(0.09, 0.0, uv.y) * smoothstep(0.35, 0.0, abs(x));
  vec3 blue = vec3(0.30, 0.68, 1.0);
  vec3 col = blue * (cone * 0.42 * scan * flicker + roll * 0.10 + base * 0.9) + grain * 0.05;
  gl_FragColor = vec4(col, 1.0);
}`;

function Hologram({ d }: { d: LookData }): ReactElement {
  const ticks = Array.from({ length: d.hp.max }, (_, i) => i < d.hp.now);
  return (
    <div className="hg">
      <Shader frag={HOLOGRAM} />
      <div className="hg-body">
        <div className="hg-name">{d.name}</div>
        <div className="hg-line">{d.species} · {d.className} {d.level}</div>
        <div className="hg-hp">
          <span className="hg-label">ХП {d.hp.now}/{d.hp.max}</span>
          <div className="hg-ticks">{ticks.map((on, i) => <i key={i} className={on ? 'on' : ''} />)}</div>
        </div>
        <div className="hg-trio">
          <div><b>{d.armorClass}</b><span>КБ</span></div>
          <div><b>{signed(d.initiative)}</b><span>ІНІЦ</span></div>
          <div><b>{d.speed}</b><span>ШВИДК</span></div>
        </div>
        <div className="hg-hexes">
          {d.abilities.map((a) => (
            <div key={a.key} className="hg-hex" title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
          ))}
        </div>
        <div className="hg-force">Сила {d.force.now}/{d.force.max} · СЛ {d.force.dc} · атака {signed(d.force.attack)}</div>
        <ul className="hg-list">
          {d.attacks.map((a) => <li key={a.name}>{a.name} <b>{signed(a.toHit)}</b> {a.damage}</li>)}
          {d.powers.slice(0, 3).map((p) => <li key={p} className="hg-power">{p}</li>)}
        </ul>
        <div className="hg-buttons">
          <button type="button">−1 ХП</button>
          <button type="button">+1 ХП</button>
        </div>
      </div>
    </div>
  );
}

const NEBULA = `
void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / u_res.y;
  float t = u_time * 0.025;
  vec2 p = uv * 1.8;
  vec2 q = vec2(fbm(p + t), fbm(p + vec2(5.2, 1.3) - t));
  vec2 r = vec2(fbm(p + 3.5 * q + vec2(1.7, 9.2) + t * 1.4), fbm(p + 3.5 * q + vec2(8.3, 2.8)));
  float f = fbm(p + 3.5 * r);
  vec3 col = mix(vec3(0.01, 0.01, 0.04), vec3(0.42, 0.10, 0.34), clamp(f * f * 2.2, 0.0, 1.0));
  col = mix(col, vec3(0.95, 0.52, 0.22), clamp(length(q) * 0.7 - 0.35, 0.0, 1.0) * f);
  col = mix(col, vec3(0.10, 0.32, 0.62), clamp(r.x * r.x, 0.0, 1.0) * 0.55);
  float star = step(0.996, hash(floor(gl_FragCoord.xy / 2.0)));
  gl_FragColor = vec4(col * 1.7 + star * 0.7, 1.0);
}`;

function Nebula({ d }: { d: LookData }): ReactElement {
  return (
    <div className="nb">
      <Shader frag={NEBULA} scale={0.5} />
      <div className="nb-body">
        <header className="nb-plate nb-head">
          <strong>{d.name}</strong>
          <span>{d.className} {d.level} · {d.background}</span>
        </header>
        <div className="nb-pucks">
          <div className="nb-puck nb-hp"><b>{d.hp.now}</b><span>з {d.hp.max} ХП</span></div>
          <div className="nb-puck"><b>{d.armorClass}</b><span>КБ</span></div>
          <div className="nb-puck"><b>{d.force.now}</b><span>з {d.force.max} Сили</span></div>
        </div>
        <div className="nb-plate nb-strip">
          <span>Ініціатива <b>{signed(d.initiative)}</b></span>
          <span>Швидкість <b>{d.speed}</b></span>
          <span>СЛ <b>{d.force.dc}</b></span>
        </div>
        <div className="nb-plate nb-abilities">
          {d.abilities.map((a) => (
            <div key={a.key} title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>
          ))}
        </div>
        <div className="nb-plate nb-skills">
          {d.skills.map((s) => <div key={s.key}><span>{s.name}</span><b>{signed(s.mod)}</b></div>)}
          {d.attacks.slice(0, 1).map((a) => <div key={a.name}><span>{a.name}</span><b>{signed(a.toHit)} · {a.damage}</b></div>)}
        </div>
        <div className="nb-keys">
          <button type="button">−1 ХП</button>
          <button type="button">+1 ХП</button>
        </div>
      </div>
    </div>
  );
}

export const CORE_LOOKS: LookVariant[] = [
  {
    id: 'cockpit',
    name: 'Кокпіт',
    idea: 'Приладова дошка бомбардувальника: фарбований метал на заклепках, круглі стрілочні прилади для ХП і Сили, характеристики в барабанних віконцях, тумблери під запобіжною кришкою. Так виглядає кабіна X-wing, а не скляний планшет.',
    borrowed: 'HUDS+GUIS, розбір інтерфейсів оригінальної трилогії й «Мандалорця»: «ретро-майбутнє» на ретро-залізі — стрілка й віконце замість графіка. Прилади намальовано SVG: поділки, червоний сектор, стрілка, повернута на частку від максимуму.',
    shader: false,
    View: Cockpit,
  },
  {
    id: 'liquid-glass',
    name: 'Рідке скло',
    idea: 'Плити не розмивають тло, а заломлюють його — як Liquid Glass. Три шари, і кожен закінчений сам: у Chrome й Edge скло гне тло, у Safari лишається розмиття з відблиском, без підтримки — щільна тонована плита.',
    borrowed: 'Smashing Magazine, «A Deep Dive Into The Wonderful World Of SVG Displacement Filtering», і поширений на CodePen прийом: feTurbulence → feDisplacementMap, підключений через backdrop-filter: url(#…). Відблиск краю — внутрішні тіні, без зображень.',
    shader: false,
    View: LiquidGlass,
  },
  {
    id: 'hologram',
    name: 'Голограма',
    idea: 'Ні панелей, ні рамок: лист — це промінь проєктора знизу, в якому висять рядки й числа. Одноколірна блакить, рядки розгортки, мерехтіння й смуга, що повзе вгору, — «зношене майбутнє» голографічних повідомлень.',
    borrowed: 'Shadertoy, типовий голографічний шейдер: конус світла з відстані до осі, синусоїда по gl_FragCoord.y для рядків, шум у часі для мерехтіння. HUDS+GUIS — голограми ЗВ одноколірні й нестабільні, тому без кольорових акцентів.',
    shader: true,
    View: Hologram,
  },
  {
    id: 'nebula',
    name: 'Туманність',
    idea: 'Жива туманність під листом — але плити на ній глухі, товсті, зі скошеними кутами й тінню, а не скляні. Перевірка висновку з першого огляду: шейдер дає глибину, тільки коли поверхні мають вагу.',
    borrowed: 'Inigo Quilez, стаття «Domain warping» (iquilezles.org): fBm усередині fBm, f(p + 4·q(p + 4·r)), колір змішано з проміжних q і r. Рахується в половинній щільності — розмиту хмару це не псує.',
    shader: true,
    View: Nebula,
  },
];
