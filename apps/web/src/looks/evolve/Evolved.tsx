// One renderer for every bred look (F-215): the same sheet, drawn from a genome.
//
// Each choice gene becomes a class on the root (ev-l-bento, ev-s-slab, ev-n-lcd, ...), each
// numeric gene and every colour a CSS custom property; evolved.css does the rest. The markup
// is the same for every genome — the layouts rearrange it, they do not rewrite it — so every
// child carries every mark the gallery requires, and takes each number from the data.
//
// The backdrops are the parents' own shaders, imported, not copied, and drawn only through
// <Shader>, which keeps every rule of F-189 (density cap, off when unseen, reduced motion,
// no software GPU).
import type { CSSProperties, ReactElement } from 'react';
import { percent, signed, type LookData } from '../data.js';
import { Shader } from '../shader.js';
import { refracts } from '../variants/core.js';
import { LIGHTNING } from '../variants/set-a.js';
import { MUSTAFAR } from '../variants/set-c.js';
import { CRAWL, MAELSTROM } from '../variants/set-d.js';
import { hasShader, type Genome } from './genome.js';
import { GLASS_ALPHA, paletteOf } from './palette.js';
import './evolved.css';

/** Each shader backdrop: whose fragment it is, and how coarse it may be drawn (blurry ones coarser). */
const BACKDROPS = {
  lava: { frag: MUSTAFAR, scale: 0.6 },
  lightning: { frag: LIGHTNING, scale: 0.7 },
  vortex: { frag: MAELSTROM, scale: 1 },
  stars: { frag: CRAWL, scale: 1 },
} as const;

function rgba(hex: string, alpha: number): string {
  const v = Number.parseInt(hex.slice(1), 16);
  return `rgba(${String((v >> 16) & 255)}, ${String((v >> 8) & 255)}, ${String(v & 255)}, ${String(alpha)})`;
}

/** The genome's numbers and colours as the custom properties evolved.css reads. */
function vars(g: Genome, uid: string): CSSProperties {
  const p = paletteOf(g);
  const map: Record<string, string> = {
    '--ev-ground': p.ground, '--ev-block': p.block, '--ev-block-hi': p.blockHi, '--ev-line': p.line,
    '--ev-ink': p.ink, '--ev-muted': p.muted,
    '--ev-accent': p.accent, '--ev-accent-text': p.accentText, '--ev-on-accent': p.onAccent, '--ev-accent-deep': p.accentDeep,
    '--ev-force': p.force, '--ev-force-text': p.forceText, '--ev-on-force': p.onForce,
    '--ev-screen': p.screen, '--ev-glass-fill': rgba(p.block, GLASS_ALPHA), '--ev-tint': `${String(p.tint)}deg`,
    '--ev-radius': `${String(g.corner > 2 ? Math.round(g.corner) : 0)}px`,
    '--ev-cut': `${String(g.corner < -2 ? Math.round(-g.corner) : 0)}px`,
    '--ev-glow': g.glow.toFixed(2), '--ev-num': g.numberScale.toFixed(2), '--ev-track': `${g.tracking.toFixed(3)}em`,
    '--ev-press': `${String(Math.round(g.press))}px`, '--ev-gap': `${String(Math.round(g.gap))}px`,
    '--ev-refract': `url(#ev-refract-${uid})`,
  };
  return map as CSSProperties;
}

/**
 * A label over a number. With glyph labels — as in "Alien script" — a big word in Bukvotron
 * stands over a small translation, the way the books are English and the table is Ukrainian.
 */
function Label({ g, big, short, small }: { g: Genome; big: string; short: string; small: string }): ReactElement {
  if (g.labels !== 'glyph') return <span className="ev-k">{short}</span>;
  return <span className="ev-k"><span className="ev-k-big">{big}</span><span className="ev-k-small">{small}</span></span>;
}

/** A big number. Its ghost — every digit an 8 — shows only in LCD windows and is not text. */
function Num({ value }: { value: string }): ReactElement {
  return <b className="ev-n" data-ghost={value.replace(/[^\s]/g, '8')}>{value}</b>;
}

function Bar({ pct }: { pct: number }): ReactElement {
  return <div className="ev-bar"><i style={{ width: `${String(pct)}%` }} /></div>;
}

export function EvolvedSheet({ genome: g, uid, d }: { genome: Genome; uid: string; d: LookData }): ReactElement {
  const hp = percent(d.hp.now, d.hp.max);
  const fp = percent(d.force.now, d.force.max);
  const glass = g.surface === 'glass';
  const classes = [
    'ev', `ev-l-${g.layout}`, `ev-s-${g.surface}`, `ev-n-${g.numerals}`, `ev-t-${g.labels}`, `ev-g-${g.gauge}`, `ev-b-${g.backdrop}`,
    g.corner < -2 ? 'ev-cut' : '', glass && refracts() ? 'ev-refract' : '',
  ].filter((c) => c !== '').join(' ');
  const backdrop = g.backdrop === 'lava' || g.backdrop === 'lightning' || g.backdrop === 'vortex' || g.backdrop === 'stars' ? BACKDROPS[g.backdrop] : null;
  return (
    <div className={classes} style={vars(g, uid)}>
      {backdrop !== null && hasShader(g) && <Shader frag={backdrop.frag} scale={backdrop.scale} className="ev-backdrop" />}
      {g.backdrop === 'scene' && (
        <div className="ev-scene" aria-hidden="true"><i className="ev-scene-a" /><i className="ev-scene-b" /><i className="ev-scene-c" /><i className="ev-scene-bar" /></div>
      )}
      {glass && (
        <svg className="ev-defs" aria-hidden="true" width="0" height="0">
          <filter id={`ev-refract-${uid}`} x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.008 0.012" numOctaves="2" seed="7" result="map" />
            <feGaussianBlur in="map" stdDeviation="3" result="soft" />
            <feDisplacementMap in="SourceGraphic" in2="soft" scale="40" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </svg>
      )}
      <div className="ev-body">
        <header className="ev-block ev-head">
          <strong className="ev-name">{d.name}</strong>
          <small>{d.species} · {d.className} {d.level} · {d.archetype}</small>
        </header>
        <section className="ev-vitals">
          {g.gauge === 'ring' ? (
            <div className="ev-block ev-ring-box">
              <div className="ev-ring" style={{ '--hp': `${String(hp)}%`, '--fp': `${String(fp)}%` } as CSSProperties}>
                <div className="ev-ring-in">
                  <Label g={g} big="ЖИТТЯ" short="ХП" small="hit points" />
                  <span className="ev-ring-hp"><Num value={String(d.hp.now)} /><em>/{d.hp.max}</em></span>
                  <Label g={g} big="СИЛА" short="СИЛА" small="the Force" />
                  <span className="ev-ring-fp"><Num value={String(d.force.now)} /><em>/{d.force.max}</em></span>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="ev-block ev-hp">
                <Label g={g} big="ЖИТТЯ" short="ХП" small="hit points" />
                <div className="ev-big"><Num value={String(d.hp.now)} /><em>/ {d.hp.max}</em></div>
                {g.gauge === 'bar' && <Bar pct={hp} />}
              </div>
              <div className="ev-block ev-force">
                <Label g={g} big="СИЛА" short="СИЛА" small="the Force" />
                <div className="ev-big"><Num value={String(d.force.now)} /><em>/ {d.force.max}</em></div>
                {g.gauge === 'bar' && <Bar pct={fp} />}
              </div>
            </>
          )}
        </section>
        <section className="ev-trio">
          <div className="ev-block ev-cell"><Label g={g} big="БРОНЯ" short="КБ" small="AC" /><Num value={String(d.armorClass)} /></div>
          <div className="ev-block ev-cell"><Label g={g} big="ХІД" short="ІНІЦ" small="initiative" /><Num value={signed(d.initiative)} /></div>
          <div className="ev-block ev-cell"><Label g={g} big="РУХ" short="ШВИДК" small="speed" /><Num value={String(d.speed)} /></div>
          <div className="ev-block ev-cell ev-dc"><Label g={g} big="СЛ" short="СЛ (DC)" small="save DC" /><Num value={String(d.force.dc)} /></div>
        </section>
        <div className="ev-deep">
          <div className="ev-deep-in">
            <section className="ev-block ev-abil">
              {d.abilities.map((a) => (
                <div key={a.key} className="ev-ab" title={a.name}>
                  <span className="ev-ab-k">{a.short}</span>
                  <Num value={String(a.score)} />
                  <i>{signed(a.mod)}</i>
                </div>
              ))}
            </section>
            <section className="ev-block ev-arms">
              <Label g={g} big="ЗБРОЯ" short="ЗБРОЯ" small="weapons" />
              {d.attacks.map((a) => <p key={a.name}><span>{a.name}</span><b>{signed(a.toHit)}</b><em>{a.damage}</em></p>)}
            </section>
          </div>
        </div>
        <div className="ev-keys">
          <button type="button" className="ev-key">−1 ХП</button>
          <button type="button" className="ev-key">+1 ХП</button>
          <button type="button" className="ev-key">Відпочинок</button>
        </div>
      </div>
    </div>
  );
}
