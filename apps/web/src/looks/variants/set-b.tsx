// Looks, set B (F-189): fourteen plain (no shader) structures, each with its own metaphor.
import type { ReactElement, ReactNode } from 'react';
import { percent, signed, type LookData } from '../data.js';
import type { LookVariant } from '../types.js';
import './set-b.css';

/** Polar to cartesian around the centre (200, 200) of a 400-unit square. */
function polar(r: number, deg: number): { x: number; y: number } {
  const a = ((deg - 90) * Math.PI) / 180;
  return { x: 200 + r * Math.cos(a), y: 200 + r * Math.sin(a) };
}

/** An annular sector between two radii and two angles, as an SVG path. */
function sector(r1: number, r2: number, a1: number, a2: number): string {
  const p1 = polar(r2, a1);
  const p2 = polar(r2, a2);
  const p3 = polar(r1, a2);
  const p4 = polar(r1, a1);
  const f = (n: number): string => n.toFixed(2);
  return `M ${f(p1.x)} ${f(p1.y)} A ${String(r2)} ${String(r2)} 0 0 1 ${f(p2.x)} ${f(p2.y)} L ${f(p3.x)} ${f(p3.y)} A ${String(r1)} ${String(r1)} 0 0 0 ${f(p4.x)} ${f(p4.y)} Z`;
}


/* ---------------------------------------------------------------- 1. terminal */

function TermBox({ title, children }: { title: string; children: ReactNode }): ReactElement {
  return (
    <div className="tm-box">
      <div className="tm-edge"><span>┌─ {title} </span><span className="tm-fill">{'─'.repeat(80)}</span><span>┐</span></div>
      <div className="tm-body"><span className="tm-wall tm-wl">{'│\n'.repeat(14)}</span><div className="tm-lines">{children}</div><span className="tm-wall tm-wr">{'│\n'.repeat(14)}</span></div>
      <div className="tm-edge"><span>└</span><span className="tm-fill">{'─'.repeat(80)}</span><span>┘</span></div>
    </div>
  );
}

function bar(now: number, max: number): string {
  const full = Math.round((percent(now, max) / 100) * 16);
  return `[${'█'.repeat(full)}${'░'.repeat(16 - full)}]`;
}

function Terminal({ d }: { d: LookData }): ReactElement {
  return (
    <div className="tm">
      <div className="tm-prompt"><span>holotable:~$</span> sheet --show</div>
      <TermBox title="ОСОБА">
        <div className="tm-name">{d.name}</div>
        <div className="tm-dim">{d.species} / {d.className} {d.level} / {d.archetype}</div>
      </TermBox>
      <TermBox title="СТАН">
        <div className="tm-line"><span>ХП</span><span className="tm-bar">{bar(d.hp.now, d.hp.max)}</span><b>{d.hp.now}</b><span>/{d.hp.max}</span></div>
        <div className="tm-line"><span>СИЛА</span><span className="tm-bar">{bar(d.force.now, d.force.max)}</span><b>{d.force.now}</b><span>/{d.force.max}</span></div>
        <div className="tm-line tm-wrap"><span>КБ=<b>{d.armorClass}</b></span><span>ІНІЦ=<b>{signed(d.initiative)}</b></span><span>ШВИДК=<b>{d.speed}</b></span><span>СЛ=<b>{d.force.dc}</b></span></div>
      </TermBox>
      <TermBox title="ХАРАКТЕРИСТИКИ">
        {d.abilities.map((a) => (
          <div key={a.key} className="tm-line tm-ab" title={a.name}><span>{a.short}</span><b>{a.score}</b><span>мод {signed(a.mod)}</span><span>сейв {signed(a.save)}{a.proficient ? '*' : ''}</span></div>
        ))}
      </TermBox>
      <TermBox title="ЗБРОЯ">
        {d.attacks.map((a) => <div key={a.name} className="tm-line tm-wrap"><span>&gt; {a.name}</span><b>{signed(a.toHit)}</b><span className="tm-dim">{a.damage}</span></div>)}
      </TermBox>
      <div className="tm-prompt tm-cmds">
        <span>holotable:~$</span>
        <button type="button">[ −1 ХП ]</button>
        <button type="button">[ +1 ХП ]</button>
        <button type="button">[ відпочинок ]</button>
        <i className="tm-cursor">█</i>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- 2. astromech */

function Astromech({ d }: { d: LookData }): ReactElement {
  const angles = [0, 60, 120, 180, 240, 300];
  return (
    <div className="am">
      <div className="am-head"><strong>{d.name}</strong><small>{d.species} · {d.className} {d.level}</small></div>
      <svg className="am-dome" viewBox="0 0 400 400" role="img" aria-label="Купол астромеха">
        <circle cx="200" cy="200" r="196" className="am-shell" />
        <circle cx="200" cy="200" r="182" className="am-track" />
        <circle cx="200" cy="200" r="182" className="am-hp" pathLength="100" strokeDasharray={`${String(percent(d.hp.now, d.hp.max))} 100`} transform="rotate(-90 200 200)" />
        <circle cx="200" cy="200" r="160" className="am-track" />
        <circle cx="200" cy="200" r="160" className="am-fp" pathLength="100" strokeDasharray={`${String(percent(d.force.now, d.force.max))} 100`} transform="rotate(-90 200 200)" />
        <circle cx="200" cy="200" r="140" className="am-ring" />
        <line x1="200" y1="60" x2="200" y2="340" className="am-seam" />
        <line x1="60" y1="200" x2="340" y2="200" className="am-seam" />
        {d.abilities.map((a, i) => {
          const p = polar(104, angles[i] ?? 0);
          return (
            <g key={a.key}>
              <circle cx={p.x} cy={p.y} r="36" className="am-node" />
              <text x={p.x} y={p.y - 12} className="am-nl">{a.short}</text>
              <text x={p.x} y={p.y + 10} className="am-nv">{a.score}</text>
              <text x={p.x} y={p.y + 26} className="am-nm">{signed(a.mod)}</text>
            </g>
          );
        })}
        <circle cx="200" cy="200" r="46" className="am-eye" />
        <text x="200" y="196" className="am-hpv">{d.hp.now}</text>
        <text x="200" y="218" className="am-hpm">/{d.hp.max} ХП</text>
      </svg>
      <div className="am-legend">
        <span className="am-lg-hp">ХП <b>{d.hp.now}</b>/{d.hp.max}</span>
        <span className="am-lg-fp">Сила <b>{d.force.now}</b>/{d.force.max}</span>
      </div>
      <div className="am-ports">
        <div><span>КБ</span><b>{d.armorClass}</b></div>
        <div><span>ІНІЦ</span><b>{signed(d.initiative)}</b></div>
        <div><span>Швидкість</span><b>{d.speed}</b></div>
        <div><span>СЛ (DC)</span><b>{d.force.dc}</b></div>
      </div>
      <div className="am-arms">{d.attacks.map((a) => <span key={a.name}>{a.name} <b>{signed(a.toHit)}</b> {a.damage}</span>)}</div>
      <div className="am-btns">
        <button type="button">−1 ХП</button><button type="button">+1 ХП</button><button type="button">Відпочинок</button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- 3. index-cards */

function IndexCards({ d }: { d: LookData }): ReactElement {
  return (
    <div className="ic">
      <section className="ic-card ic-force">
        <span className="ic-tab">Сили</span>
        <div className="ic-peek">
          <span>Сила <b>{d.force.now}</b>/{d.force.max}</span><span>СЛ <b>{d.force.dc}</b></span>
          <span className="ic-powers">{d.powers.join(' · ')}</span>
        </div>
      </section>
      <section className="ic-card ic-stats">
        <span className="ic-tab">Характеристики</span>
        <div className="ic-peek ic-scores">
          {d.abilities.map((a) => <div key={a.key} title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>)}
        </div>
      </section>
      <section className="ic-card ic-combat">
        <span className="ic-tab">Бій</span>
        <div className="ic-who"><strong>{d.name}</strong><small>{d.species} · {d.className} {d.level}</small></div>
        <div className="ic-vitals">
          <div className="ic-hp"><span>ХП</span><b>{d.hp.now}</b><em>/{d.hp.max}</em></div>
          <div><span>КБ</span><b>{d.armorClass}</b></div>
          <div><span>ІНІЦ</span><b>{signed(d.initiative)}</b></div>
          <div><span>ШВИДК</span><b>{d.speed}</b></div>
        </div>
        <ul className="ic-arms">{d.attacks.map((a) => <li key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b><em>{a.damage}</em></li>)}</ul>
        <div className="ic-btns">
          <button type="button">−1 ХП</button><button type="button">+1 ХП</button><button type="button">Відпочинок</button>
        </div>
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------- 4. sabacc */

function Sabacc({ d }: { d: LookData }): ReactElement {
  return (
    <div className="sb">
      <div className="sb-title"><strong>{d.name}</strong><small>{d.className} {d.level} · {d.archetype}</small></div>
      <div className="sb-hand">
        {d.abilities.map((a, i) => (
          <div key={a.key} className="sb-card" title={a.name} style={{ transform: `rotate(${String((i - 2.5) * 8)}deg)`, zIndex: i }}>
            <span className="sb-idx"><b>{a.score}</b><i>{a.short}</i></span>
            <span className="sb-pip">{signed(a.mod)}</span>
            <span className="sb-idx sb-idx-b"><b>{a.score}</b><i>{a.short}</i></span>
          </div>
        ))}
      </div>
      <div className="sb-table">
        <div className="sb-main">
          <span className="sb-idx"><b>{d.armorClass}</b><i>КБ</i></span>
          <div className="sb-hp"><span>ХП</span><b>{d.hp.now}</b><em>/{d.hp.max}</em></div>
          <div className="sb-mini"><span>ІНІЦ {signed(d.initiative)}</span><span>ШВИДК {d.speed}</span></div>
          <span className="sb-idx sb-idx-b"><b>{d.armorClass}</b><i>КБ</i></span>
        </div>
        <div className="sb-deck">
          <div className="sb-back" />
          <div className="sb-deck-label">Сила <b>{d.force.now}</b>/{d.force.max}<br />СЛ {d.force.dc}</div>
        </div>
      </div>
      <div className="sb-arms">{d.attacks.map((a) => <span key={a.name}>{a.name} {signed(a.toHit)}</span>)}</div>
      <div className="sb-btns"><button type="button">−1 ХП</button><button type="button">+1 ХП</button><button type="button">Відпочинок</button></div>
    </div>
  );
}

/* ---------------------------------------------------------------- 5. split-flap */

function Tile({ children }: { children: ReactNode }): ReactElement {
  return <span className="sf-tile">{children}</span>;
}

function FlapRow({ label, values }: { label: string; values: string[] }): ReactElement {
  return (
    <div className="sf-row">
      <span className="sf-label">{label}</span>
      <span className="sf-tiles">{values.map((v, i) => <Tile key={`${v}-${String(i)}`}>{v}</Tile>)}</span>
    </div>
  );
}

function SplitFlap({ d }: { d: LookData }): ReactElement {
  return (
    <div className="sf">
      <div className="sf-head"><span>ВІДБУТТЯ</span><span>СТАН</span></div>
      <FlapRow label="РЕЙС" values={[d.name]} />
      <FlapRow label="ХП" values={[String(d.hp.now), '/', String(d.hp.max)]} />
      <FlapRow label="КБ" values={[String(d.armorClass)]} />
      <FlapRow label="ІНІЦ" values={[signed(d.initiative)]} />
      <FlapRow label="ШВИДК" values={[String(d.speed)]} />
      <FlapRow label="СИЛА" values={[String(d.force.now), '/', String(d.force.max)]} />
      <FlapRow label="СЛ" values={[String(d.force.dc)]} />
      <div className="sf-sep" />
      {d.abilities.map((a) => <FlapRow key={a.key} label={a.short} values={[String(a.score), signed(a.mod)]} />)}
      <div className="sf-sep" />
      {d.attacks.map((a) => <FlapRow key={a.name} label="ЗБРОЯ" values={[a.name, signed(a.toHit)]} />)}
      <div className="sf-btns"><button type="button">−1 ХП</button><button type="button">+1 ХП</button><button type="button">Відпочинок</button></div>
    </div>
  );
}

/* ---------------------------------------------------------------- 6. utility-belt */

function UtilityBelt({ d }: { d: LookData }): ReactElement {
  const pouch = (label: string, value: string, extra?: string): ReactElement => (
    <div className="ub-pouch"><span className="ub-flap" /><span className="ub-l">{label}</span><b>{value}</b>{extra !== undefined && <em>{extra}</em>}</div>
  );
  return (
    <div className="ub">
      <div className="ub-strap ub-s4">
        {pouch('ХП', String(d.hp.now), `з ${String(d.hp.max)}`)}
        {pouch('КБ', String(d.armorClass))}
        {pouch('ІНІЦ', signed(d.initiative))}
        {pouch('ШВИДК', String(d.speed))}
      </div>
      <div className="ub-buckle"><strong>{d.name}</strong><small>{d.species} · {d.className} {d.level}</small></div>
      <div className="ub-strap ub-s3">
        {pouch('СИЛА', String(d.force.now), `з ${String(d.force.max)}`)}
        {pouch('СЛ', String(d.force.dc))}
        {pouch('Кредити', String(d.credits))}
      </div>
      <div className="ub-strap ub-s3">
        {d.abilities.map((a) => <div key={a.key} className="ub-pouch ub-small" title={a.name}><span className="ub-flap" /><span className="ub-l">{a.short}</span><b>{a.score}</b><em>{signed(a.mod)}</em></div>)}
      </div>
      <div className="ub-arms">{d.attacks.map((a) => <span key={a.name}>{a.name} <b>{signed(a.toHit)}</b></span>)}</div>
      <div className="ub-btns"><button type="button">−1 ХП</button><button type="button">+1 ХП</button><button type="button">Відпочинок</button></div>
    </div>
  );
}

/* ---------------------------------------------------------------- 7. dejarik */

function Dejarik({ d }: { d: LookData }): ReactElement {
  const outer: { l: string; v: string }[] = [
    { l: 'КБ', v: String(d.armorClass) },
    { l: 'ІНІЦ', v: signed(d.initiative) },
    { l: 'ШВИДК', v: String(d.speed) },
    { l: 'СЛ', v: String(d.force.dc) },
    { l: 'СИЛА', v: `${String(d.force.now)}/${String(d.force.max)}` },
    { l: 'ПМ', v: signed(d.proficiency) },
  ];
  return (
    <div className="dj">
      <div className="dj-head"><strong>{d.name}</strong><small>{d.className} {d.level} · {d.archetype}</small></div>
      <svg className="dj-board" viewBox="0 0 400 400" role="img" aria-label="Дошка дежарик">
        {outer.map((o, i) => {
          const a1 = i * 60 + 2;
          const a2 = i * 60 + 58;
          const p = polar(173, i * 60 + 30);
          return (
            <g key={o.l}>
              <path d={sector(150, 196, a1, a2)} className={i % 2 === 0 ? 'dj-o1' : 'dj-o2'} />
              <text x={p.x} y={p.y - 3} className="dj-ol">{o.l}</text>
              <text x={p.x} y={p.y + 15} className="dj-ov">{o.v}</text>
            </g>
          );
        })}
        {d.abilities.map((a, i) => {
          const p = polar(108, i * 60 + 30);
          return (
            <g key={a.key}>
              <path d={sector(66, 146, i * 60 + 2, i * 60 + 58)} className={i % 2 === 0 ? 'dj-i1' : 'dj-i2'} />
              <text x={p.x} y={p.y - 10} className="dj-al">{a.short}</text>
              <text x={p.x} y={p.y + 12} className="dj-av">{a.score}</text>
              <text x={p.x} y={p.y + 27} className="dj-am">{signed(a.mod)}</text>
            </g>
          );
        })}
        <circle cx="200" cy="200" r="60" className="dj-core" />
        <text x="200" y="190" className="dj-cl">ХП</text>
        <text x="200" y="222" className="dj-cv">{d.hp.now}</text>
        <text x="200" y="242" className="dj-cm">/{d.hp.max}</text>
      </svg>
      <div className="dj-arms">{d.attacks.map((a) => <span key={a.name}>{a.name} <b>{signed(a.toHit)}</b></span>)}</div>
      <div className="dj-btns"><button type="button">−1 ХП</button><button type="button">+1 ХП</button><button type="button">Відпочинок</button></div>
    </div>
  );
}

/* ---------------------------------------------------------------- 8. cantina-neon */

function CantinaNeon({ d }: { d: LookData }): ReactElement {
  return (
    <div className="cn">
      <div className="cn-sign cn-name"><span className="cn-bracket" /><strong>{d.name}</strong><span className="cn-bracket" /></div>
      <div className="cn-small">{d.species} · {d.className} {d.level} · {d.archetype}</div>
      <div className="cn-row">
        <div className="cn-tube cn-pink"><span>ХП</span><b>{d.hp.now}</b><em>/{d.hp.max}</em></div>
        <div className="cn-tube cn-cyan"><span>КБ</span><b>{d.armorClass}</b></div>
      </div>
      <div className="cn-row cn-row3">
        <div className="cn-tube cn-amber"><span>ІНІЦ</span><b>{signed(d.initiative)}</b></div>
        <div className="cn-tube cn-amber"><span>ШВИДК</span><b>{d.speed}</b></div>
        <div className="cn-tube cn-green"><span>СЛ</span><b>{d.force.dc}</b></div>
      </div>
      <div className="cn-tube cn-green cn-wide"><span>СИЛА</span><b>{d.force.now}</b><em>/{d.force.max}</em></div>
      <div className="cn-abs">
        {d.abilities.map((a) => <div key={a.key} className="cn-ab" title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>)}
      </div>
      <div className="cn-menu">{d.attacks.map((a) => <div key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b><em>{a.damage}</em></div>)}</div>
      <div className="cn-btns"><button type="button">−1 ХП</button><button type="button">+1 ХП</button><button type="button">Відпочинок</button></div>
    </div>
  );
}

/* ---------------------------------------------------------------- 9. ships-log */

function Entry({ node, stamp, label, children, fresh }: { node: string; stamp: string; label: string; children: ReactNode; fresh?: boolean }): ReactElement {
  return (
    <li className={`sl-entry${fresh === true ? ' sl-fresh' : ''}`}>
      <span className={`sl-node sl-${node}`} />
      <div className="sl-stamp">{stamp}</div>
      <div className="sl-text"><span className="sl-label">{label}</span><span className="sl-val">{children}</span></div>
    </li>
  );
}

function ShipsLog({ d }: { d: LookData }): ReactElement {
  return (
    <div className="sl">
      <div className="sl-head"><strong>БОРТОВИЙ ЖУРНАЛ</strong><span>{d.name} · {d.className} {d.level}</span></div>
      <ol className="sl-line">
        <Entry node="a" stamp="НОВИЙ ЗАПИС" label="ХП" fresh><b>{d.hp.now}</b> з {d.hp.max}</Entry>
        <Entry node="b" stamp="ЗАПИС" label="Сила"><b>{d.force.now}</b> з {d.force.max}, СЛ <b>{d.force.dc}</b></Entry>
        <Entry node="b" stamp="ЗАПИС" label="КБ"><b>{d.armorClass}</b></Entry>
        <Entry node="b" stamp="ЗАПИС" label="Ініціатива"><b>{signed(d.initiative)}</b></Entry>
        <Entry node="b" stamp="ЗАПИС" label="Швидкість"><b>{d.speed}</b></Entry>
        {d.abilities.map((a) => <Entry key={a.key} node="c" stamp={a.short} label={a.name}><b>{a.score}</b> ({signed(a.mod)})</Entry>)}
        {d.attacks.map((a) => <Entry key={a.name} node="d" stamp="ЗБРОЯ" label={a.name}>{signed(a.toHit)} · {a.damage}</Entry>)}
      </ol>
      <div className="sl-btns"><button type="button">−1 ХП</button><button type="button">+1 ХП</button><button type="button">Відпочинок</button></div>
    </div>
  );
}

/* ---------------------------------------------------------------- 10. archive */

function Archive({ d }: { d: LookData }): ReactElement {
  return (
    <div className="ar">
      <div className="ar-plaque">
        <strong>{d.name}</strong>
        <div className="ar-plate">
          <span>ХП <b>{d.hp.now}</b>/{d.hp.max}</span><span>КБ <b>{d.armorClass}</b></span>
          <span>ІНІЦ <b>{signed(d.initiative)}</b></span><span>ШВИДК <b>{d.speed}</b></span>
        </div>
      </div>
      <div className="ar-shelf">
        {d.abilities.map((a, i) => (
          <div key={a.key} className={`ar-book ar-c${String(i)}`} title={a.name} style={{ height: `${String(100 + a.score * 6)}px` }}>
            <span className="ar-band" /><span className="ar-t">{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i>
          </div>
        ))}
      </div>
      <div className="ar-plank" />
      <div className="ar-shelf ar-low">
        {d.powers.map((p, i) => <div key={p} className={`ar-book ar-slim ar-c${String(i + 2)}`}><span className="ar-t">{p}</span></div>)}
        <div className="ar-force">Сила <b>{d.force.now}</b>/{d.force.max}<small>СЛ {d.force.dc}</small></div>
      </div>
      <div className="ar-plank" />
      <div className="ar-arms">{d.attacks.map((a) => <span key={a.name}>{a.name} {signed(a.toHit)}</span>)}</div>
      <div className="ar-btns"><button type="button">−1 ХП</button><button type="button">+1 ХП</button><button type="button">Відпочинок</button></div>
    </div>
  );
}

/* ---------------------------------------------------------------- 11. swiss-grid */

function SwissGrid({ d }: { d: LookData }): ReactElement {
  return (
    <div className="sw">
      <div className="sw-bar" />
      <header className="sw-head"><h3>{d.name}</h3><p>{d.species}, {d.className} {d.level}<br />{d.archetype}</p></header>
      <div className="sw-hp"><b>{d.hp.now}</b><span>/ {d.hp.max}<br />ХП</span></div>
      <div className="sw-grid">
        <div className="sw-label">КБ</div><div className="sw-num">{d.armorClass}</div>
        <div className="sw-label">Ініціатива</div><div className="sw-num">{signed(d.initiative)}</div>
        <div className="sw-label">Швидкість</div><div className="sw-num">{d.speed}</div>
        <div className="sw-label">Сила</div><div className="sw-num">{d.force.now}<small>/{d.force.max}</small></div>
        <div className="sw-label">СЛ (DC)</div><div className="sw-num">{d.force.dc}</div>
      </div>
      <div className="sw-abs">
        {d.abilities.map((a) => <div key={a.key} title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>)}
      </div>
      <ul className="sw-arms">{d.attacks.map((a) => <li key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b><em>{a.damage}</em></li>)}</ul>
      <div className="sw-btns"><button type="button">−1 ХП</button><button type="button">+1 ХП</button><button type="button">Відпочинок</button></div>
    </div>
  );
}

/* ---------------------------------------------------------------- 12. id-card */

function IdCard({ d }: { d: LookData }): ReactElement {
  const field = (l: string, v: string): ReactElement => <div className="id-f"><span>{l}</span><b>{v}</b></div>;
  return (
    <div className="id">
      <div className="id-card">
        <div className="id-top"><span>ПОСВІДЧЕННЯ ОСОБИ</span><i className="id-chip" /></div>
        <div className="id-mid">
          <div className="id-photo"><span className="id-head" /><span className="id-body" /><span className="id-holo" /></div>
          <div className="id-data">
            <div className="id-name">{d.name}</div>
            {field('Вид', d.species)}
            {field('Клас', `${d.className} ${String(d.level)}`)}
            {field('Шлях', d.archetype)}
          </div>
        </div>
        <div className="id-fields">
          {field('ХП', `${String(d.hp.now)} / ${String(d.hp.max)}`)}
          {field('КБ', String(d.armorClass))}
          {field('ІНІЦ', signed(d.initiative))}
          {field('Швидкість', String(d.speed))}
          {field('Сила', `${String(d.force.now)} / ${String(d.force.max)}`)}
          {field('СЛ (DC)', String(d.force.dc))}
        </div>
        <div className="id-abs">{d.abilities.map((a) => <div key={a.key} title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>)}</div>
        <div className="id-arms">{d.attacks.map((a) => <span key={a.name}>{a.name} {signed(a.toHit)}</span>)}</div>
        <div className="id-code" />
      </div>
      <div className="id-btns"><button type="button">−1 ХП</button><button type="button">+1 ХП</button><button type="button">Відпочинок</button></div>
    </div>
  );
}

/* ---------------------------------------------------------------- 13. cargo-label */

function CargoLabel({ d }: { d: LookData }): ReactElement {
  return (
    <div className="cl">
      <div className="cl-hazard" />
      <div className="cl-label">
        <div className="cl-to"><span>ОТРИМУВАЧ</span><strong>{d.name}</strong><small>{d.species} · {d.className} {d.level}</small></div>
        <div className="cl-codes">
          {d.abilities.map((a) => <div key={a.key} title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>)}
        </div>
        <div className="cl-meta">
          <div><span>КБ</span><b>{d.armorClass}</b></div>
          <div><span>ІНІЦ</span><b>{signed(d.initiative)}</b></div>
          <div><span>ШВИДК</span><b>{d.speed}</b></div>
          <div><span>СЛ</span><b>{d.force.dc}</b></div>
        </div>
        <div className="cl-force">СИЛА: <b>{d.force.now}</b> / {d.force.max}</div>
        <div className="cl-cargo">{d.attacks.map((a) => <span key={a.name}>ВАНТАЖ: {a.name} {signed(a.toHit)}</span>)}</div>
        <div className="cl-coupon">
          <span className="cl-scissors">✂</span>
          <div><span>ХП — ВІДРИВНИЙ ТАЛОН</span><b>{d.hp.now}</b><em>/{d.hp.max}</em></div>
        </div>
        <div className="cl-barcode" />
      </div>
      <div className="cl-btns"><button type="button">−1 ХП</button><button type="button">+1 ХП</button><button type="button">Відпочинок</button></div>
    </div>
  );
}

/* ---------------------------------------------------------------- 14. glove */

function Glove({ d }: { d: LookData }): ReactElement {
  const key = (l: string, v: string, cls = ''): ReactElement => <div className={`gl-key ${cls}`}><span>{l}</span><b>{v}</b></div>;
  return (
    <div className="gl">
      <div className="gl-screen"><strong>{d.name}</strong><small>{d.className} {d.level} · {d.species}</small></div>
      <div className="gl-pad">
        {key('ХП', `${String(d.hp.now)}/${String(d.hp.max)}`, 'gl-wide gl-red')}
        {key('КБ', String(d.armorClass))}
        {key('ІНІЦ', signed(d.initiative))}
        {key('Швидкість', String(d.speed))}
        {key('СЛ (DC)', String(d.force.dc), 'gl-wide')}
        {key('Сила', `${String(d.force.now)}/${String(d.force.max)}`, 'gl-wide gl-blue')}
        {d.abilities.map((a) => <div key={a.key} className="gl-key gl-ab" title={a.name}><span>{a.short}</span><b>{a.score}</b><i>{signed(a.mod)}</i></div>)}
      </div>
      <div className="gl-arms">{d.attacks.map((a) => <span key={a.name}>{a.name} {signed(a.toHit)}</span>)}</div>
      <div className="gl-act">
        <button type="button" className="gl-btn gl-minus">−1 ХП</button>
        <button type="button" className="gl-btn gl-plus">+1 ХП</button>
        <button type="button" className="gl-btn gl-rest">Відпочинок</button>
      </div>
    </div>
  );
}

export const SET_B: LookVariant[] = [
  {
    id: 'terminal', name: 'Термінал', shader: false, View: Terminal,
    idea: 'Лист як текстовий режим старого комп\'ютера: бурштин на чорному, рамки з символів, командний рядок і шкали з блоків. Так виглядають консолі імперських і повстанських баз.',
    borrowed: 'Панелі лише з символів box-drawing (┌─┐│└┘) у моноширинному шрифті, шкали з █░, мигаючий курсор — прийом ретро-терміналів із розбору HUDS+GUIS про ретро-футуристичний UI на старому залізі.',
  },
  {
    id: 'astromech', name: 'Астромех', shader: false, View: Astromech,
    idea: 'Радіальний лист, як купол астромеха зверху: кільця, ХП і Сила дугами, шість характеристик по колу навколо «ока». Синьо-біло-срібна палітра дроїда.',
    borrowed: 'SVG-кільця зі stroke-dasharray і pathLength=100 дають дугові індикатори без обчислення довжини кола; концентричні кільця — прийом радіальних дашбордів із добірок Collect UI та HUDS+GUIS.',
  },
  {
    id: 'index-cards', name: 'Картотека', shader: false, View: IndexCards,
    idea: 'Три паперові картки з язичками, що виглядають з-за передньої: «Бій» спереду, «Характеристики» й «Сили» визирають зверху. Як архів даних чи журнал вербувальника.',
    borrowed: 'Накладені картки з язичками й від\'ємним margin-top, щоб у видно лише смугу задньої картки — стопка-вкладки з патернів Mobbin; кожен папір має власний колір і дрібну тінь.',
  },
  {
    id: 'sabacc', name: 'Сабак', shader: false, View: Sabacc,
    idea: 'Характеристики як віяло карт у руці з кутовими індексами, а головна карта — велика попереду; колода з візерунком позаду зберігає Силу. Сабак — картярська гра з саги.',
    borrowed: 'Віяло з rotate() від спільного transform-origin унизу картки, кутові індекси (другий — повернутий на 180°) і візерунок сорочки з conic/repeating-градієнтів — техніка карткового UI з Recent та Codrops.',
  },
  {
    id: 'split-flap', name: 'Табло', shader: false, View: SplitFlap,
    idea: 'Табло відправлень космопорту: кожне значення в темній плитці з лінією розрізу посередині, рядки як рейси. Жовто-білі символи на чорному.',
    borrowed: 'Плитка з лінією розрізу — один linear-gradient із різким переходом на 50% і тінню, рядки-рейси з табличної типографіки аеропортів; прийом із добірок Minimal Gallery про моноширинні табличні сайти.',
  },
  {
    id: 'utility-belt', name: 'Ремінь', shader: false, View: UtilityBelt,
    idea: 'Пояс мисливця за головами: шкіряні й брезентові кишені зі строчкою, у кожній по одному числу, а пряжка в центрі несе імʼя. На телефоні ремінь переходить у кілька рядків.',
    borrowed: 'Строчка — dashed-рамка всередині кишені на відступі, клапани й шкіра з багатошарових градієнтів і inset-тіней; скевоморфна матеріальність, яку показують Awwwards-сайти про ремесло.',
  },
  {
    id: 'dejarik', name: 'Дежарик', shader: false, View: Dejarik,
    idea: 'Кругла ігрова дошка голошахів: концентричні кільця з чергуваних сегментів, у сегментах числа, а в центрі — ХП. Це та сама гра, у яку грає Чубакка.',
    borrowed: 'Кільцеві сектори як SVG-path із двома дугами (функція sector) та чергуванням двох відтінків; текст у центрах сегментів. Техніка радіальної розмітки з SVG-статей Codrops.',
  },
  {
    id: 'cantina-neon', name: 'Неон кантини', shader: false, View: CantinaNeon,
    idea: 'Неонові трубки на темній цегляній стіні: імʼя й числа світяться, трубки кріпляться на скобах, ледь мерехтять. Атмосфера кантини, де сидить компанія.',
    borrowed: 'Неон — кілька шарів text-shadow різного радіуса й box-shadow довкола порожнистої рамки; мерехтіння лише під no-preference. Прийом неонової типографіки з добірок Recent та Lapa Ninja.',
  },
  {
    id: 'ships-log', name: 'Бортовий журнал', shader: false, View: ShipsLog,
    idea: 'Вертикальна лінія часу: кожен показник — рядок журналу з вузлом на лінії й штампом, найновіший запис — поточні ХП. Скупо, моноширинно, як бортовий самописець.',
    borrowed: 'Вертикальна лінія з вузлами (pseudo-елемент і абсолютне позиціонування) та штампи під кутом із рамкою; патерн timeline зі зразків Page Flows і Refero для історій записів.',
  },
  {
    id: 'archive', name: 'Архів', shader: false, View: Archive,
    idea: 'Полиця бібліотеки джедаїв: кожна характеристика — корінець книги стоячи, висота за значенням, плашка з ХП і КБ на латунній табличці. Зверху полиця, нижче — сили як тонкі томи.',
    borrowed: 'Корінці через writing-mode: vertical-rl і різні висоти за даними, дошки полиць з градієнтів; латунна табличка з inset-тінями. Прийом вертикальної типографіки з SiteInspire.',
  },
  {
    id: 'swiss-grid', name: 'Швейцарська сітка', shader: false, View: SwissGrid,
    idea: 'Міжнародний типографічний стиль: сувора сітка, величезні цифри з вирівнюванням ліворуч, червона смуга-акцент, чорне на білому. Асиметрія, що контрастує з усім іншим у наборі.',
    borrowed: 'Двоколонкова сітка з ширшою лівою колонкою, гігантські цифри з щільним line-height й tabular-nums, один червоний акцент; прийом швейцарської типографіки з добірок SiteInspire та Minimal Gallery.',
  },
  {
    id: 'id-card', name: 'Посвідчення', shader: false, View: IdCard,
    idea: 'Службове посвідчення з голографічним захистом: силует у рамці, чіп, штрихкод, поля даних. Так виглядає пропуск імперського офіцера або ID вільного торговця.',
    borrowed: 'Голографічна смуга — conic-gradient із різнобарвними стопами, штрихкод — repeating-linear-gradient, силует з двох border-radius фігур; прийом CSS-малювання документів із Codrops.',
  },
  {
    id: 'cargo-label', name: 'Вантажна етикетка', shader: false, View: CargoLabel,
    idea: 'Етикетка на ящику: попереджувальні смуги, трафаретні підписи, великі коди-характеристики, відривний талон під ХП і штрихкод на крафтовому папері.',
    borrowed: 'Смуги небезпеки — repeating-linear-gradient під 45°, перфорація відривного талона dashed-рамкою, трафаретні підписи великою літерою з letter-spacing; прийом промислового UI з HUDS+GUIS.',
  },
  {
    id: 'glove', name: 'Рукавиця', shader: false, View: Glove,
    idea: 'Інтерфейс для рук у рукавицях: величезні рельєфні клавіші апаратури, кожен показник — фізична клавіша. Максимально зрозуміло, що натискається, як на панелі шатла.',
    borrowed: 'Скевоморфна клавіша: світлий верхній край inset-тінню, товста нижня тінь-«ніжка» і translateY на :active; клавіші по 64px заввишки. Прийом апаратних контролів із добірок UI Garage та Mobbin.',
  },
];
