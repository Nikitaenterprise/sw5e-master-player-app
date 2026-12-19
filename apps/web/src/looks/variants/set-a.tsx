// Looks, set A (F-189): fourteen structurally different sheets.
import type { ReactElement, ReactNode } from 'react';
import { percent, signed, type LookData } from '../data.js';
import { Shader } from '../shader.js';
import type { LookVariant } from '../types.js';
import './set-a.css';

/** Point on a circle, angle in degrees, 0 = right, -90 = up. */
function polar(angle: number, radius: number): [number, number] {
  const r = (angle * Math.PI) / 180;
  return [Math.round(Math.cos(r) * radius * 10) / 10, Math.round(Math.sin(r) * radius * 10) / 10];
}

/* ------------------------------------------------------------------ 1. Imperial */

function ImCell({ code, label, big, small, align }: { code: string; label: string; big: ReactNode; small?: ReactNode; align: 'l' | 'r' }): ReactElement {
  return (
    <div className={`im-cell im-${align}`}>
      <i className="im-code">{code}</i>
      <span className="im-label">{label}</span>
      <b className="im-big">{big}</b>
      {small !== undefined && <em className="im-small">{small}</em>}
    </div>
  );
}

function Imperial({ d }: { d: LookData }): ReactElement {
  const rows: [ReactElement, ReactElement][] = [
    [<ImCell key="hp" code="VIT-01" label="ХП" big={<>{d.hp.now}<small>/{d.hp.max}</small></>} align="r" />,
      <ImCell key="fo" code="FRC-02" label="СИЛА" big={<>{d.force.now}<small>/{d.force.max}</small></>} align="l" />],
    [<ImCell key="ac" code="DEF-03" label="КБ" big={d.armorClass} align="r" />,
      <ImCell key="dc" code="FRC-04" label="СЛ (DC)" big={d.force.dc} align="l" />],
    [<ImCell key="in" code="MOV-05" label="ІНІЦ" big={signed(d.initiative)} align="r" />,
      <ImCell key="sp" code="MOV-06" label="ШВИДКІСТЬ" big={d.speed} align="l" />],
    ...[0, 1, 2].map((i): [ReactElement, ReactElement] => {
      const l = d.abilities[i];
      const r = d.abilities[i + 3];
      return [
        <ImCell key={`l${String(i)}`} code={`ATR-0${String(i + 1)}`} label={l?.short ?? ''} big={l?.score} small={`мод ${signed(l?.mod ?? 0)} · сейв ${signed(l?.save ?? 0)}`} align="r" />,
        <ImCell key={`r${String(i)}`} code={`ATR-0${String(i + 4)}`} label={r?.short ?? ''} big={r?.score} small={`мод ${signed(r?.mod ?? 0)} · сейв ${signed(r?.save ?? 0)}`} align="l" />,
      ];
    }),
  ];
  return (
    <div className="im">
      <header className="im-head">
        <i>IMP/{d.level}</i>
        <strong>{d.name}</strong>
        <i>{d.className}</i>
      </header>
      <div className="im-grid">
        {rows.map(([l, r], i) => (
          <div key={i} className="im-row">{l}<span className="im-axis" />{r}</div>
        ))}
      </div>
      <div className="im-arms">
        {d.attacks.map((a) => (
          <div key={a.name} className="im-arm"><i className="im-code">WPN</i><span>{a.name}</span><b>{signed(a.toHit)}</b><em>{a.damage}</em></div>
        ))}
      </div>
      <div className="im-keys">
        <button type="button">−1 ХП</button>
        <button type="button" className="im-red">Відпочинок</button>
        <button type="button">+1 ХП</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 2. Rebel briefing */

function RebelBriefing({ d }: { d: LookData }): ReactElement {
  const hp = polar(-90, 80 * (d.hp.now / Math.max(1, d.hp.max)));
  const fo = polar(30, 80 * (d.force.now / Math.max(1, d.force.max)));
  const ac = polar(150, 80 * Math.min(1, d.armorClass / 20));
  const pts = [hp, fo, ac].map((p) => p.join(',')).join(' ');
  return (
    <div className="rb">
      <section className="rb-slide">
        <span className="rb-no">01</span>
        <div className="rb-body">
          <h3>ОПЕРАТИВНИК</h3>
          <strong className="rb-name">{d.name}</strong>
          <p>{d.species} · {d.className} {d.level} · {d.archetype}</p>
        </div>
      </section>
      <section className="rb-slide">
        <span className="rb-no">02</span>
        <div className="rb-body rb-target">
          <h3>ЦІЛЬ: СТАН</h3>
          <svg viewBox="-100 -100 200 200" role="img" aria-label="Діаграма ХП, Сили та КБ">
            {[27, 54, 80].map((r) => <circle key={r} r={r} className="rb-ring" />)}
            <line x1="-95" x2="95" className="rb-axis" /><line y1="-95" y2="95" className="rb-axis" />
            <polygon points={pts} className="rb-poly" />
            {[hp, fo, ac].map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="5" className="rb-dot" />)}
          </svg>
          <ul className="rb-legend">
            <li><b>{d.hp.now}</b>/{d.hp.max} ХП</li>
            <li><b>{d.force.now}</b>/{d.force.max} Сила · СЛ {d.force.dc}</li>
            <li>КБ <b>{d.armorClass}</b></li>
            <li>Ініціатива <b>{signed(d.initiative)}</b></li>
            <li>Швидкість <b>{d.speed}</b></li>
          </ul>
        </div>
      </section>
      <section className="rb-slide">
        <span className="rb-no">03</span>
        <div className="rb-body">
          <h3>РЕСУРСИ</h3>
          <div className="rb-abs">
            {d.abilities.map((a) => <div key={a.key} title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>)}
          </div>
          {d.attacks.map((a) => <p key={a.name} className="rb-arm"><b>{a.name}</b> {signed(a.toHit)} · {a.damage}</p>)}
          <div className="rb-keys">
            <button type="button">−1 ХП</button>
            <button type="button">+1 ХП</button>
          </div>
        </div>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ 3. Datapad */

function Datapad({ d }: { d: LookData }): ReactElement {
  return (
    <div className="dp">
      <div className="dp-case">
        <i className="dp-screw dp-tl" /><i className="dp-screw dp-tr" /><i className="dp-screw dp-bl" /><i className="dp-screw dp-br" />
        <div className="dp-brand"><span>DP-3</span><span className="dp-led" /></div>
        <div className="dp-lcd">
          <div className="dp-line dp-title">&gt; {d.name}</div>
          <div className="dp-line dp-dim">{d.species}/{d.className}/{String(d.level)}</div>
          <div className="dp-line">ХП <b>{d.hp.now}</b>/{d.hp.max} <span className="dp-bar"><i style={{ width: `${String(percent(d.hp.now, d.hp.max))}%` }} /></span></div>
          <div className="dp-line">СИЛА <b>{d.force.now}</b>/{d.force.max} СЛ <b>{d.force.dc}</b></div>
          <div className="dp-line">КБ <b>{d.armorClass}</b> ІНІЦ <b>{signed(d.initiative)}</b> ШВ <b>{d.speed}</b></div>
          <div className="dp-grid">
            {d.abilities.map((a) => <div key={a.key} title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>)}
          </div>
          {d.attacks.map((a) => <div key={a.name} className="dp-line dp-dim">{a.name} {signed(a.toHit)} {a.damage}</div>)}
          <div className="dp-line dp-cursor">&gt;_</div>
        </div>
        <div className="dp-hw">
          <button type="button" className="dp-btn">−1 ХП</button>
          <button type="button" className="dp-btn dp-round">ОК</button>
          <button type="button" className="dp-btn">+1 ХП</button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 4. Vector-77 */

function Vector77({ d }: { d: LookData }): ReactElement {
  const verticals = Array.from({ length: 15 }, (_, i) => i - 7);
  const horizontals = [8, 14, 24, 40, 62, 92];
  return (
    <div className="v7">
      <header className="v7-head">
        <strong>{d.name}</strong>
        <span>{d.className} {d.level}</span>
      </header>
      <div className="v7-row v7-two">
        <div className="v7-box"><span>ХП</span><b>{d.hp.now}</b><i>/{d.hp.max}</i></div>
        <div className="v7-box v7-y"><span>СИЛА</span><b>{d.force.now}</b><i>/{d.force.max}</i></div>
      </div>
      <div className="v7-row v7-four">
        <div className="v7-box"><span>КБ</span><b>{d.armorClass}</b></div>
        <div className="v7-box"><span>ІНІЦ</span><b>{signed(d.initiative)}</b></div>
        <div className="v7-box"><span>ШВ</span><b>{d.speed}</b></div>
        <div className="v7-box v7-y"><span>СЛ</span><b>{d.force.dc}</b></div>
      </div>
      <div className="v7-row v7-six">
        {d.abilities.map((a) => <div key={a.key} className="v7-box" title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>)}
      </div>
      <div className="v7-list">
        {d.attacks.map((a) => <p key={a.name}>{a.name} <b>{signed(a.toHit)}</b> {a.damage}</p>)}
      </div>
      <div className="v7-keys">
        <button type="button">−1 ХП</button>
        <button type="button">+1 ХП</button>
      </div>
      <svg className="v7-floor" viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden="true">
        {verticals.map((i) => <line key={i} x1="200" y1="0" x2={200 + i * 60} y2="100" />)}
        {horizontals.map((y) => <line key={y} x1="0" x2="400" y1={y} y2={y} />)}
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------ 5. Carbonite */

function Carbonite({ d }: { d: LookData }): ReactElement {
  return (
    <div className="cb">
      <header className="cb-slab cb-head">
        <strong>{d.name}</strong>
        <span>{d.species} · {d.className} {d.level}</span>
      </header>
      <div className="cb-pair">
        <div className="cb-slab cb-stat"><span>ХП</span><b>{d.hp.now}</b><i>з {d.hp.max}</i></div>
        <div className="cb-slab cb-stat"><span>СИЛА</span><b>{d.force.now}</b><i>з {d.force.max} · СЛ {d.force.dc}</i></div>
      </div>
      <div className="cb-trio">
        <div className="cb-well"><span>КБ</span><b>{d.armorClass}</b></div>
        <div className="cb-well"><span>ІНІЦ</span><b>{signed(d.initiative)}</b></div>
        <div className="cb-well"><span>ШВИДК</span><b>{d.speed}</b></div>
      </div>
      <div className="cb-abs">
        {d.abilities.map((a) => <div key={a.key} className="cb-block" title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>)}
      </div>
      <div className="cb-well cb-arms">
        {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b><em>{a.damage}</em></p>)}
      </div>
      <div className="cb-keys">
        <button type="button" className="cb-key">−1 ХП</button>
        <button type="button" className="cb-key">+1 ХП</button>
        <button type="button" className="cb-key">Відпочинок</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 6. Blade */

const BLADE = `
void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float t = u_time;
  float dx = abs(uv.x - 0.5) * 2.0;
  float w = u_res.x * 0.5;
  float py = u_res.y - gl_FragCoord.y;
  float dy = max(0.0, w - py) / w;
  float d = length(vec2(dx, dy));
  float core = smoothstep(0.42, 0.05, d);
  float glow = exp(-d * 2.6);
  float shimmer = 0.85 + 0.15 * noise(vec2(uv.y * 14.0 - t * 6.0, t));
  float hum = 0.9 + 0.1 * sin(t * 24.0);
  vec3 edge = vec3(0.15, 0.55, 1.0);
  vec3 col = edge * glow * shimmer * hum * 1.3 + vec3(0.8, 0.95, 1.0) * core;
  float alpha = clamp(glow * 1.2, 0.0, 1.0);
  gl_FragColor = vec4(col * alpha, 1.0);
}`;

function Blade({ d }: { d: LookData }): ReactElement {
  return (
    <div className="bl">
      <div className="bl-track">
        <div className="bl-blade" style={{ height: `${String(percent(d.hp.now, d.hp.max))}%` }}>
          <Shader frag={BLADE} scale={0.5} />
        </div>
        <div className="bl-emitter"><i /><i /></div>
      </div>
      <div className="bl-body">
        <header className="bl-plate bl-head">
          <strong>{d.name}</strong>
          <span>{d.className} {d.level} · {d.archetype}</span>
        </header>
        <div className="bl-plate bl-hp"><span>ХП клинка</span><b>{d.hp.now}</b><i>/ {d.hp.max}</i></div>
        <div className="bl-trio">
          <div className="bl-plate"><span>КБ</span><b>{d.armorClass}</b></div>
          <div className="bl-plate"><span>ІНІЦ</span><b>{signed(d.initiative)}</b></div>
          <div className="bl-plate"><span>ШВИДК</span><b>{d.speed}</b></div>
        </div>
        <div className="bl-plate bl-force"><span>Сила</span><b>{d.force.now}</b><i>/{d.force.max} · СЛ {d.force.dc}</i></div>
        <div className="bl-abs">
          {d.abilities.map((a) => <div key={a.key} className="bl-plate" title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>)}
        </div>
        {d.attacks.map((a) => <div key={a.name} className="bl-plate bl-arm"><span>{a.name}</span><b>{signed(a.toHit)}</b><i>{a.damage}</i></div>)}
        <div className="bl-keys">
          <button type="button">−1 ХП</button>
          <button type="button">+1 ХП</button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 7. Print shop */

function PrintShop({ d }: { d: LookData }): ReactElement {
  return (
    <div className="ps">
      <div className="ps-top"><span>№ {d.level}</span><span>Вечірній випуск</span><span>{d.credits} кр.</span></div>
      <header className="ps-mast">
        <h2>{d.name}</h2>
        <p>{d.species} · {d.className} · {d.archetype}</p>
      </header>
      <div className="ps-cols">
        <article className="ps-art">
          <h3>Здоровʼя</h3>
          <p className="ps-huge">{d.hp.now}<small>з {d.hp.max}</small></p>
          <h3>Сила</h3>
          <p className="ps-huge">{d.force.now}<small>з {d.force.max}</small></p>
          <p className="ps-note">Складність (СЛ) {d.force.dc}</p>
        </article>
        <article className="ps-art">
          <h3>Захист</h3>
          <p className="ps-big">КБ {d.armorClass}</p>
          <h3>Хід</h3>
          <p className="ps-big">ІНІЦ {signed(d.initiative)}</p>
          <p className="ps-note">Швидкість {d.speed}</p>
        </article>
      </div>
      <div className="ps-abs">
        {d.abilities.map((a) => <div key={a.key} title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>)}
      </div>
      <div className="ps-list">
        <h3>Озброєння</h3>
        {d.attacks.map((a) => <p key={a.name}><b>{a.name}</b>, {signed(a.toHit)}, {a.damage}.</p>)}
      </div>
      <div className="ps-keys">
        <button type="button">−1 ХП</button>
        <button type="button">+1 ХП</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 8. Blueprint */

function Blueprint({ d }: { d: LookData }): ReactElement {
  return (
    <div className="bp">
      <div className="bp-dim">
        <svg viewBox="0 0 300 20" preserveAspectRatio="none" aria-hidden="true">
          <line x1="8" y1="10" x2="292" y2="10" />
          <path d="M 2 10 L 14 5 L 14 15 Z M 298 10 L 286 5 L 286 15 Z" />
          <line x1="2" y1="0" x2="2" y2="20" /><line x1="298" y1="0" x2="298" y2="20" />
        </svg>
        <span><b>{d.hp.now}</b> / {d.hp.max} ХП</span>
      </div>
      <div className="bp-dim bp-dim-force">
        <svg viewBox="0 0 300 20" preserveAspectRatio="none" aria-hidden="true">
          <line x1="8" y1="10" x2={String(8 + 284 * (d.force.now / Math.max(1, d.force.max)))} y2="10" />
          <line x1="2" y1="0" x2="2" y2="20" />
        </svg>
        <span><b>{d.force.now}</b> / {d.force.max} Сила · СЛ {d.force.dc}</span>
      </div>
      <div className="bp-calls">
        <div className="bp-call"><b>{d.armorClass}</b><i /><span>КБ · клас броні</span></div>
        <div className="bp-call"><b>{signed(d.initiative)}</b><i /><span>ІНІЦ · ініціатива</span></div>
        <div className="bp-call"><b>{d.speed}</b><i /><span>ШВИДК · фути</span></div>
      </div>
      <div className="bp-abs">
        {d.abilities.map((a, i) => (
          <div key={a.key} className="bp-ab" title={a.name}>
            <span className="bp-no">{String(i + 1)}</span>
            <b>{a.score}</b>
            <em>{a.short} {signed(a.mod)}</em>
          </div>
        ))}
      </div>
      <div className="bp-arms">
        {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span> <b>{signed(a.toHit)}</b> {a.damage}</p>)}
      </div>
      <div className="bp-keys">
        <button type="button">−1 ХП</button>
        <button type="button">+1 ХП</button>
      </div>
      <table className="bp-title">
        <tbody>
          <tr><th>ПРОЄКТ</th><td>{d.name}</td></tr>
          <tr><th>ТИП</th><td>{d.species} / {d.className} {d.level}</td></tr>
          <tr><th>РЕВ.</th><td>{d.archetype}</td></tr>
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------ 9. Sensor */

const RADAR = `
void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y) * 2.0;
  float r = length(p);
  float a = atan(p.y, p.x);
  float sweep = fract((u_time * 0.35) - a / 6.2831853);
  float beam = pow(1.0 - sweep, 14.0) * step(r, 0.98);
  float rings = smoothstep(0.012, 0.0, abs(fract(r * 4.0) - 0.0) * 0.25) * step(r, 0.99);
  rings += smoothstep(0.015, 0.0, abs(r - 0.98));
  float spokes = smoothstep(0.012, 0.0, abs(sin(a * 6.0)) * r * 0.5) * step(r, 0.98) * 0.5;
  vec2 cell = floor(p * 7.0);
  float bl = step(0.93, hash(cell + 3.0));
  float lit = bl * smoothstep(0.45, 0.0, length(fract(p * 7.0) - 0.5)) * pow(1.0 - sweep, 2.0) * step(r, 0.95);
  vec3 g = vec3(0.2, 1.0, 0.45);
  vec3 col = g * (beam * 0.75 + rings * 0.35 + spokes * 0.3 + lit * 1.2) + vec3(0.0, 0.05, 0.03);
  gl_FragColor = vec4(col, 1.0);
}`;

function Sensor({ d }: { d: LookData }): ReactElement {
  return (
    <div className="sn">
      <div className="sn-scope">
        <Shader frag={RADAR} scale={0.7} />
        <div className="sn-blips">
          {d.abilities.map((a, i) => {
            const [x, y] = polar(-90 + i * 60, 41);
            return (
              <div key={a.key} className="sn-blip" title={a.name} style={{ left: `${String(50 + x)}%`, top: `${String(50 + y)}%` }}>
                <span>{a.short}</span><b>{a.score}</b>
              </div>
            );
          })}
          <div className="sn-core"><b>{d.hp.now}</b><span>з {d.hp.max} ХП</span></div>
        </div>
      </div>
      <div className="sn-console">
        <div className="sn-who"><strong>{d.name}</strong><span>{d.className} {d.level}</span></div>
        <div className="sn-reads">
          <div><span>КБ</span><b>{d.armorClass}</b></div>
          <div><span>ІНІЦ</span><b>{signed(d.initiative)}</b></div>
          <div><span>ШВИДК</span><b>{d.speed}</b></div>
          <div><span>СИЛА</span><b>{d.force.now}/{d.force.max}</b></div>
          <div><span>СЛ</span><b>{d.force.dc}</b></div>
        </div>
        {d.attacks.map((a) => <div key={a.name} className="sn-arm"><span>{a.name}</span><b>{signed(a.toHit)}</b><i>{a.damage}</i></div>)}
        <div className="sn-keys">
          <button type="button">−1 ХП</button>
          <button type="button">+1 ХП</button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 10. Beskar */

function Beskar({ d }: { d: LookData }): ReactElement {
  return (
    <div className="bk">
      <header className="bk-helm">
        <div className="bk-visor">
          <strong>{d.name}</strong>
          <div className="bk-stem"><b>{d.hp.now}</b><i>{d.hp.max}</i></div>
        </div>
      </header>
      <p className="bk-rank">{d.species} · {d.className} {d.level} · {d.archetype}</p>
      <div className="bk-row">
        <div className="bk-plate"><span>КБ</span><b>{d.armorClass}</b></div>
        <div className="bk-plate"><span>ІНІЦ</span><b>{signed(d.initiative)}</b></div>
        <div className="bk-plate"><span>ШВИДК</span><b>{d.speed}</b></div>
      </div>
      <div className="bk-plate bk-force"><span>СИЛА</span><b>{d.force.now}</b><i>/ {d.force.max}</i><em>СЛ {d.force.dc}</em></div>
      <div className="bk-abs">
        {d.abilities.map((a, i) => (
          <div key={a.key} className="bk-plate bk-ab" title={a.name}>
            <u className="bk-glyph">{['◆', '▲', '▼', '◈', '✦', '⬢'][i]}</u>
            <span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i>
          </div>
        ))}
      </div>
      <div className="bk-plate bk-arms">
        {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b><em>{a.damage}</em></p>)}
      </div>
      <div className="bk-keys">
        <button type="button">−1 ХП</button>
        <button type="button">+1 ХП</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 11. Alien script */

function AlienScript({ d }: { d: LookData }): ReactElement {
  return (
    <div className="as">
      <div className="as-side"><span>{d.name}</span></div>
      <div className="as-main">
        <p className="as-sub">{d.species} · {d.className} {d.level} · {d.archetype}</p>
        <section className="as-sec">
          <h2>ЖИТТЯ</h2><small>hit points</small>
          <p className="as-num">{d.hp.now}<span>/{d.hp.max}</span></p>
        </section>
        <section className="as-sec as-right">
          <h2>СИЛА</h2><small>the Force · СЛ {d.force.dc}</small>
          <p className="as-num">{d.force.now}<span>/{d.force.max}</span></p>
        </section>
        <section className="as-trio">
          <div><h3>БРОНЯ</h3><small>КБ</small><b>{d.armorClass}</b></div>
          <div><h3>РУХ</h3><small>швидкість</small><b>{d.speed}</b></div>
          <div><h3>ХІД</h3><small>ініціатива</small><b>{signed(d.initiative)}</b></div>
        </section>
        <section className="as-abs">
          {d.abilities.map((a) => (
            <div key={a.key} title={a.name}><h3>{a.short}</h3><b>{a.score}</b><small>{signed(a.mod)}</small></div>
          ))}
        </section>
        <section className="as-arms">
          <h3>ЗБРОЯ</h3><small>weapons</small>
          {d.attacks.map((a) => <p key={a.name}>{a.name} <b>{signed(a.toHit)}</b> {a.damage}</p>)}
        </section>
        <div className="as-keys">
          <button type="button">−1 ХП</button>
          <button type="button">+1 ХП</button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 12. Hyperspace */

const STREAKS = `
void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * u_res) / u_res.y;
  float r = length(p);
  float a = atan(p.y, p.x) / 6.2831853 + 0.5;
  float n = 90.0;
  float id = floor(a * n);
  float lane = fract(a * n);
  float h = hash(vec2(id, 3.0));
  float speed = 0.35 + h * 0.9;
  float z = fract(1.0 / (r + 0.05) * 0.08 - u_time * speed * 0.5 + h * 7.0);
  float tail = pow(z, 6.0);
  float width = smoothstep(0.5, 0.0, abs(lane - 0.5)) * (0.25 + r * 1.4);
  float v = tail * width * smoothstep(0.02, 0.4, r) * step(0.55, hash(vec2(id, 9.0)));
  vec3 col = mix(vec3(0.35, 0.55, 1.0), vec3(1.0), v) * v * 2.2;
  col += vec3(0.25, 0.4, 1.0) * smoothstep(0.35, 0.0, r) * 0.55;
  gl_FragColor = vec4(col, 1.0);
}`;

function Hyperspace({ d }: { d: LookData }): ReactElement {
  return (
    <div className="hs">
      <Shader frag={STREAKS} scale={0.6} />
      <div className="hs-body">
        <div className="hs-space" />
        <section className="hs-canopy">
          <i className="hs-strut hs-sl" /><i className="hs-strut hs-sr" />
          <div className="hs-who"><strong>{d.name}</strong><span>{d.className} {d.level}</span></div>
          <div className="hs-vit">
            <div><span>ХП</span><b>{d.hp.now}</b><i>/{d.hp.max}</i></div>
            <div><span>СИЛА</span><b>{d.force.now}</b><i>/{d.force.max}</i></div>
          </div>
          <div className="hs-abs">
            {d.abilities.map((a) => <div key={a.key} title={a.name}><span>{a.short}</span><b>{a.score}</b></div>)}
          </div>
        </section>
        <div className="hs-dash">
          <span>КБ <b>{d.armorClass}</b></span>
          <span>ІНІЦ <b>{signed(d.initiative)}</b></span>
          <span>ШВ <b>{d.speed}</b></span>
          <span>СЛ <b>{d.force.dc}</b></span>
          {d.attacks.slice(0, 1).map((a) => <span key={a.name} className="hs-arm">{a.name} {signed(a.toHit)}</span>)}
          <button type="button">−1 ХП</button>
          <button type="button">+1 ХП</button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 13. Holocron */

const CRYSTAL = `
void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * u_res) / u_res.y - vec2(0.0, 0.14);
  float t = u_time;
  float w1 = abs(cos(t * 0.8));
  float w2 = abs(sin(t * 0.8));
  vec2 q = p * 2.4;
  float h1 = abs(q.x) / (0.12 + 0.55 * w1) + abs(q.y) / 0.95;
  float h2 = abs(q.x) / (0.12 + 0.55 * w2) + abs(q.y) / 0.95;
  float e1 = smoothstep(0.045, 0.0, abs(h1 - 1.0));
  float e2 = smoothstep(0.045, 0.0, abs(h2 - 1.0));
  float body = smoothstep(1.0, 0.7, min(h1, h2));
  float spine = smoothstep(0.03, 0.0, abs(q.x)) * step(abs(q.y), 0.95);
  float inner = fbm(q * 2.5 + vec2(0.0, t * 0.6)) * body;
  float halo = exp(-length(q) * 1.4) * 0.5;
  vec3 gold = vec3(1.0, 0.72, 0.28);
  vec3 blue = vec3(0.3, 0.55, 1.0);
  vec3 col = blue * (inner * 0.9 + halo) + gold * (e1 + e2 + spine * 0.6) * 1.1;
  float sp = step(0.985, hash(floor(gl_FragCoord.xy / 3.0) + floor(t * 2.0))) * halo * 3.0;
  gl_FragColor = vec4(col + sp * gold, 1.0);
}`;

function Holocron({ d }: { d: LookData }): ReactElement {
  return (
    <div className="hc">
      <div className="hc-crown">
        <Shader frag={CRYSTAL} scale={0.7} />
        <div className="hc-title"><strong>{d.name}</strong><span>{d.className} {d.level} · {d.archetype}</span></div>
      </div>
      <div className="hc-stones">
        <div className="hc-tab hc-wide">
          <p><span>ХП</span><b>{d.hp.now}</b><i>/{d.hp.max}</i></p>
          <p><span>СИЛА</span><b>{d.force.now}</b><i>/{d.force.max}</i></p>
        </div>
        <div className="hc-tab hc-three">
          <p><span>КБ</span><b>{d.armorClass}</b></p>
          <p><span>ІНІЦ</span><b>{signed(d.initiative)}</b></p>
          <p><span>ШВИДК</span><b>{d.speed}</b></p>
          <p><span>СЛ</span><b>{d.force.dc}</b></p>
        </div>
        <div className="hc-tab hc-abs">
          {d.abilities.map((a) => <p key={a.key} title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></p>)}
        </div>
        <div className="hc-tab hc-arms">
          {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b><i>{a.damage}</i></p>)}
        </div>
        <div className="hc-keys">
          <button type="button">−1 ХП</button>
          <button type="button">+1 ХП</button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 14. Force lightning */

/** Also a backdrop of the bred looks (F-215). */
export const LIGHTNING = `
float bolt(float s, float q, float seed, float amp) {
  float tt = floor(u_time * 14.0);
  float off = 9.0 + (noise(vec2(s * 0.045 + seed, tt * 0.7 + seed)) - 0.5) * amp
            + (noise(vec2(s * 0.19 + seed * 2.0, tt)) - 0.5) * amp * 0.45;
  float dd = abs(q - off);
  return 1.4 / (dd * dd * 0.5 + 0.6) * (0.55 + 0.45 * hash(vec2(tt, seed)));
}
void main() {
  vec2 px = gl_FragCoord.xy;
  vec2 res = u_res;
  float k = 0.0;
  k += bolt(px.y, px.x, 1.0, 20.0) + bolt(px.y, px.x, 5.0, 14.0);
  k += bolt(px.y, res.x - px.x, 2.0, 20.0) + bolt(px.y, res.x - px.x, 6.0, 14.0);
  k += bolt(px.x, res.y - px.y, 3.0, 20.0) + bolt(px.x, px.y, 4.0, 20.0);
  vec3 col = vec3(0.45, 0.35, 1.0) * k * 0.55 + vec3(0.9, 0.9, 1.0) * max(0.0, k - 1.1) * 0.5;
  gl_FragColor = vec4(col, 1.0);
}`;

function ForceLightning({ d }: { d: LookData }): ReactElement {
  return (
    <div className="fl">
      <Shader frag={LIGHTNING} scale={0.7} />
      <div className="fl-sheet">
        <header className="fl-head"><strong>{d.name}</strong><span>{d.species} · {d.className} {d.level}</span></header>
        <div className="fl-vit">
          <div className="fl-cut"><span>ХП</span><b>{d.hp.now}</b><i>/ {d.hp.max}</i></div>
          <div className="fl-cut fl-v"><span>СИЛА</span><b>{d.force.now}</b><i>/ {d.force.max} · СЛ {d.force.dc}</i></div>
        </div>
        <div className="fl-trio">
          <div className="fl-cut"><span>КБ</span><b>{d.armorClass}</b></div>
          <div className="fl-cut"><span>ІНІЦ</span><b>{signed(d.initiative)}</b></div>
          <div className="fl-cut"><span>ШВИДК</span><b>{d.speed}</b></div>
        </div>
        <div className="fl-abs">
          {d.abilities.map((a) => <div key={a.key} className="fl-cut" title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>)}
        </div>
        <div className="fl-cut fl-arms">
          {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b><i>{a.damage}</i></p>)}
          <p className="fl-pw">{d.powers.join(' · ')}</p>
        </div>
        <div className="fl-keys">
          <button type="button">−1 ХП</button>
          <button type="button">+1 ХП</button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ the list */

export const SET_A: LookVariant[] = [
  {
    id: 'imperial', name: 'Імперський', shader: false, View: Imperial,
    idea: 'Строга дзеркальна симетрія: дві колонки ідуть рівно від центральної осі з тонкою червоною лінією, дані лежать у прямокутних клітинках із крихітними кодами. Ні заокруглень, ні кольору, крім одного червоного — так виглядають імперські термінали.',
    borrowed: 'HUDS+GUIS, розбір імперських екранів «Андора»: сіра моноспектральна палітра, кодові мітки на клітинках і жодної декорації. Дзеркальність дає CSS-сітка 1fr 6px 1fr, де ліва клітинка вирівняна до осі справа, а права зліва.',
  },
  {
    id: 'rebel-briefing', name: 'Повстанський брифінг', shader: false, View: RebelBriefing,
    idea: 'Лист як брифінг у кімнаті повстанців: три великі пронумеровані слайди 01, 02, 03 на темно-синьому, помаранчеві акценти. Стан персонажа накреслено мішенню з нанесеними точками ХП, Сили й КБ.',
    borrowed: 'Land-book і Lapa Ninja: прийом великих нумерованих секцій у лендінгах. Діаграма — інлайн-SVG: концентричні кільця, на променях точки на відстані від центру, пропорційній частці від максимуму, зʼєднані полігоном.',
  },
  {
    id: 'datapad', name: 'Датапад', shader: false, View: Datapad,
    idea: 'Фізичний пристрій: товстий корпус із гвинтами по кутах, малий утоплений LCD зелено-сірого кольору й апаратні кнопки під екраном. Дані лежать на слабоконтрастному екранчику, як у польовому планшеті.',
    borrowed: 'HUDS+GUIS, пост про «Мандалорця» S2 та «ретро-майбутнє на ретро-залізі»: інтерфейс живе в корпусі з кнопками. LCD зроблено внутрішніми тінями й сіткою пікселів із repeating-linear-gradient, гвинти — радіальними градієнтами.',
  },
  {
    id: 'vector-77', name: 'Вектор-77', shader: false, View: Vector77,
    idea: 'Векторний дисплей 1977 року: лише контури, жодних заливок, тонкі блакитні й жовті лінії на чорному. Числа в дротяних рамках, а внизу SVG-підлога з перспективною сіткою, що сходиться до горизонту.',
    borrowed: 'HUDS+GUIS, розбір інтерфейсів оригінальної трилогії: векторна графіка кінця сімдесятих. Перспективна сітка — SVG: промені з точки сходу й горизонталі зі зростаючим кроком. Ефект світіння дає text-shadow та box-shadow без заливок.',
  },
  {
    id: 'carbonite', name: 'Карбоніт', shader: false, View: Carbonite,
    idea: 'Усе витиснуто з одного темного металевого моноліту: рельєф із шарів тіней, випуклі цифри, кнопки як виступаючі блоки. Сіро-бронзова гама, жодних окремих карток, лише висоти одного матеріалу.',
    borrowed: 'UI Garage і Collect UI: нейморфний прийом «м’якого рельєфу». Тут жорсткіший: два шари box-shadow (світлий угорі ліворуч, темний унизу праворуч) плюс inset для заглибин, а цифри мають text-shadow, що піднімає їх над плитою.',
  },
  {
    id: 'blade', name: 'Клинок', shader: true, View: Blade,
    idea: 'Світлова шабля горить уздовж лівого краю і є смужкою ХП: довжина клинка дорівнює частці здоровʼя. Праворуч дані лежать на рифлених металевих пластинах руків’я, а під клинком темна ємітер-головка.',
    borrowed: 'Shadertoy, типовий шейдер «світлового меча»: яскраве біле ядро з експоненційним ореолом від відстані до осі та мерехтіння від шуму вздовж довжини. Висоту клинка задає висота блока в відсотках, шейдер сам заокруглює кінчик за пікселями.',
  },
  {
    id: 'print-shop', name: 'Друкарня', shader: false, View: PrintShop,
    idea: 'Чиста типографіка без панелей: газетна шпальта з шапкою, колонками, лініями-правилами, величезними серифними цифрами й капітельними підписами. Чорнило на кремовому газетному папері.',
    borrowed: 'SiteInspire і Typewolf: редакційні сайти, де структуру створюють лише шрифти й лінії. Колонки — CSS grid із вертикальним правилом між ними, підписи малими капітелями (font-variant), цифри серифні (Georgia).',
  },
  {
    id: 'blueprint', name: 'Креслення', shader: false, View: Blueprint,
    idea: 'Технічне креслення на синій кальці: білі лінії, розмірні лінії зі стрілками на кінцях, виноски з колами навколо чисел і штамп-таблиця в кутку. Характеристики подано як позначені деталі креслення.',
    borrowed: 'Мінімалістичні сайти з Minimal Gallery та інженерні креслення: розмірна лінія як SVG із трикутними стрілками, число в розриві лінії. Сітка — два повторні лінійні градієнти, штамп — HTML-таблиця з тонкими рамками.',
  },
  {
    id: 'sensor', name: 'Сенсор', shader: true, View: Sensor,
    idea: 'Радарний екран: велике коло з розгорткою вгорі, характеристики як підписані відмітки по кільцю, а внизу міцна консольна смуга з показниками. Зелений фосфор на темному, точки спалахують, коли промінь їх проходить.',
    borrowed: 'The Book of Shaders: полярні координати та patterns. Промінь — pow(1 − кутова відстань) від atan, кільця й спиці з fract, відмітки з hash по клітинках, що світяться після проходу променя. HUDS+GUIS для стилю зеленого CRT.',
  },
  {
    id: 'beskar', name: 'Бескар', shader: false, View: Beskar,
    idea: 'Мандалорські кувані пластини: шліфована сталь, молотові краї, скошені шви. Шапка має форму Т-подібного візора з іменем у ньому, а на пластинах карбовані знаки замість заголовків.',
    borrowed: 'HUDS+GUIS і «Мандалорець»: груба броня замість гладкої техніки. Шліфований метал — repeating-linear-gradient із вузьких світлих смуг, фаски — світлі/темні border-color по сторонах, візор — clip-path polygon у формі літери Т.',
  },
  {
    id: 'alien-script', name: 'Чуже письмо', shader: false, View: AlienScript,
    idea: 'Структурою є сам шрифт: гігантські заголовки Букво-трону, під ними крихітні переклади, величезні цифри моноширинним шрифтом, жодних рамок. Імʼя йде боком уздовж краю, вертикальний ритм тримають лише поля й тонкі лінії.',
    borrowed: 'Awwwards і SiteInspire: типографічні сайти, де заголовок на пів екрана замінює компоненти. Імʼя повернуто writing-mode: vertical-rl; цифри винесено в JetBrains Mono, бо Букво-трон цифр не має.',
  },
  {
    id: 'hyperspace', name: 'Гіперпростір', shader: true, View: Hyperspace,
    idea: 'Тунель зоряних смуг, що розходяться від центру, і більше нічого: контент сидить на одній важкій горизонтальній рамі ліхтаря кабіни посередині та в компактній панелі внизу. Ефект стрибка Тисячолітнього сокола.',
    borrowed: 'Codrops / tympanus.net: «Hyperspace Text» та «High-speed Light Trails in Three.js»: промені з центру з окремою швидкістю. Шейдер: кут через atan ділиться на смуги, кожна має hash-швидкість, хвіст — pow від fract відстані.',
  },
  {
    id: 'holocron', name: 'Голокрон', shader: true, View: Holocron,
    idea: 'Угорі світиться обертовий кристал-голокрон, а лист висічений у темних кам’яних табличках із вирізаними літерами. Золоті грані на синьому серці кристала, а під ним важкий камінь замість скла.',
    borrowed: 'Shadertoy: 2D-обман обертання: два ромби, ширини яких змінюються як |cos| і |sin|, грані — смуга навколо рівняння ромба, всередині fBm (The Book of Shaders). Вирізані літери — text-shadow із темним зверху й світлим знизу.',
  },
  {
    id: 'force-lightning', name: 'Блискавка Сили', shader: true, View: ForceLightning,
    idea: 'Фіолетово-сині дуги блискавок тріщать уздовж країв рами навколо важкого обсидіанового листа з гострими кутастими секціями. Для Сандри, яка знає Force Lightning: блискавки живуть на межі, не заважаючи цифрам.',
    borrowed: 'Shadertoy, прийом електричної дуги: лінія зі зміщенням від шуму, інтенсивність 1/d² навколо неї, кадри змінюються кроками (floor від часу) для різкого тріскотіння. Обсидіан — clip-path із зрізаними кутами й глянцева смуга-градієнт.',
  },
];
