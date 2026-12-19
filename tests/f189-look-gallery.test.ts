// Test for F-189: sixty looks of one sheet, a tick and a comment on each.
//
// What it holds: the set is as big as the record says; every look has a name, an idea and
// the technique it took; all show the same numbers — Sandra Vong's real ones — and take
// them from the data, not from their own markup; the choices survive a reload and never
// reach the event log; the shaders cap pixel density and stop when unseen; nothing comes
// from the network. The pressing of buttons is in tests/browser/f189-look-gallery.browser.ts.
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { LOOKS } from '../apps/web/src/looks/variants/index.js';
import { LOOK_DATA, requiredMarks, signed, type LookData } from '../apps/web/src/looks/data.js';
import { canvasSize, shaderMode, PIXEL_CAP } from '../apps/web/src/looks/shader.js';
import { CHOICES_KEY, loadChoices, saveChoices, summaryFileName, summaryText, withChoice } from '../apps/web/src/looks/choices.js';
import { Gallery } from '../apps/web/src/looks/Gallery.js';
import { computeSummaries } from '../apps/server/src/sheets.js';

const root = join(import.meta.dirname, '..');
const LOOKS_DIR = join(root, 'apps', 'web', 'src', 'looks');
const registry = readFileSync(join(root, 'docs', 'ФІЧІ.md'), 'utf8');
const record = registry.slice(registry.indexOf('### F-189 · '), registry.indexOf('\n### F-', registry.indexOf('### F-189 · ') + 10));

/** The text a person sees: tags out, entities back. */
const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
const render = (look: (typeof LOOKS)[number], d: LookData): string => renderToStaticMarkup(createElement(look.View, { d }));

/** Every file of the gallery: code, styles. */
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
}
const sources = files(LOOKS_DIR);
const variantCode = sources.filter((f) => f.includes(`${join('looks', 'variants')}`) && /\.tsx?$/.test(f));
const variantCss = sources.filter((f) => f.includes(`${join('looks', 'variants')}`) && f.endsWith('.css'));

/** A stylesheet without the blocks that only apply when motion is welcome. */
function withoutMotionBlocks(css: string): string {
  let s = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const head = /@media\s*\(\s*prefers-reduced-motion:\s*no-preference\s*\)\s*\{/;
  for (let m = head.exec(s); m !== null; m = head.exec(s)) {
    let depth = 0;
    let j = m.index + m[0].length - 1;
    for (; j < s.length; j += 1) {
      if (s[j] === '{') depth += 1;
      if (s[j] === '}') { depth -= 1; if (depth === 0) break; }
    }
    s = s.slice(0, m.index) + s.slice(j + 1);
  }
  return s;
}

describe('F-189 · шістдесят виглядів', () => {
  it('у наборі рівно стільки варіантів, скільки каже реєстр, і з шейдером приблизно половина', () => {
    const said = /\*\*Варіантів у наборі:\*\* (\d+)/.exec(record)?.[1];
    expect(said, 'у записі F-189 є рядок «**Варіантів у наборі:** N»').toBeDefined();
    expect(LOOKS.length, 'стільки варіантів, скільки в реєстрі').toBe(Number(said));
    const shaders = LOOKS.filter((l) => l.shader).length;
    expect(Math.abs(shaders * 2 - LOOKS.length), `з шейдером ${String(shaders)} із ${String(LOOKS.length)} — має бути близько половини`).toBeLessThanOrEqual(8);
  });

  it('кожен має назву, пояснення й записаний прийом; позначки не повторюються', () => {
    const ids = LOOKS.map((l) => l.id);
    expect(new Set(ids).size, `повтори: ${ids.filter((id, i) => ids.indexOf(id) !== i).join(', ')}`).toBe(ids.length);
    const names = LOOKS.map((l) => l.name);
    expect(new Set(names).size, 'назви не повторюються').toBe(names.length);
    for (const look of LOOKS) {
      expect(look.id, `позначка «${look.id}» — латиницею`).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(look.name.trim(), `«${look.id}»: назва`).not.toBe('');
      expect(look.idea.length, `«${look.name}»: пояснення, що це й чому ЗВ`).toBeGreaterThan(60);
      expect(look.borrowed.length, `«${look.name}»: який прийом узято й звідки`).toBeGreaterThan(40);
    }
  });

  for (const look of LOOKS) {
    it(`«${look.name}» (${look.id}) показує ті самі числа й бере їх із даних`, () => {
      const seen = text(render(look, LOOK_DATA));
      for (const mark of requiredMarks(LOOK_DATA)) expect(seen, `«${look.name}»: бракує «${mark}»`).toContain(mark);
      // The same look on other numbers: if it wrote any of them by hand, the old one stays.
      const other: LookData = {
        ...LOOK_DATA, name: 'Перевірна Особа', hp: { now: 7, max: 23 }, armorClass: 17, speed: 35,
        force: { ...LOOK_DATA.force, now: 3, max: 21, dc: 15 },
        attacks: LOOK_DATA.attacks.map((a, i) => ({ ...a, name: `Перевірна зброя ${String(i + 1)}` })),
      };
      const changed = text(render(look, other));
      for (const mark of requiredMarks(other)) expect(changed, `«${look.name}»: на інших даних бракує «${mark}»`).toContain(mark);
      for (const stale of ['Сандра Вонг', 'Vibrostaff']) expect(changed, `«${look.name}»: «${stale}» вписано в розмітку, а не взято з даних`).not.toContain(stale);
    });
  }

  it('числа набору — справжні числа Сандри Вонг, як їх рахує рушій', () => {
    const sheets = computeSummaries(root, join(root, 'tests', 'fixtures', 'characters', 'source-exports'));
    const s = sheets['sandra-vong'];
    expect(s, 'Сандра є серед заморожених персонажів').toBeDefined();
    if (s === undefined) return;
    const d = LOOK_DATA;
    expect(d.name).toBe(s.name);
    expect(d.hp.max, 'максимум ХП').toBe(s.maxHitPoints);
    expect(d.armorClass, 'КБ').toBe(s.armorClass);
    expect(d.initiative, 'ініціатива').toBe(s.initiative);
    expect(d.proficiency).toBe(s.proficiencyBonus);
    expect(d.passivePerception).toBe(s.passivePerception);
    expect(d.speed, 'швидкість').toBe(s.details.speed.walk);
    expect(d.level).toBe(s.details.level);
    expect(d.force.max, 'поінти Сили').toBe(s.forcePoints?.max);
    expect(d.force.dc, 'СЛ сил').toBe(s.forcePoints?.dcLight);
    expect(signed(d.force.attack).replace('−', '-')).toBe(s.details.casting[0]?.attack);
    expect(d.hitDice).toEqual(s.hitDice[0]);
    expect(d.credits).toBe(s.credits);
    for (const a of d.abilities) {
      expect(a.score, a.key).toBe(s.details.abilityScores[a.key]);
      expect(a.mod, a.key).toBe(s.abilityModifiers[a.key]);
      expect(a.save, a.key).toBe(s.savingThrows[a.key]);
      expect(a.proficient, a.key).toBe(s.details.proficientSaves.includes(a.key));
    }
    for (const k of d.skills) expect(k.mod, k.key).toBe(s.skills.find((x) => x.name === k.key)?.modifier);
    for (const a of d.attacks) {
      const real = s.attacks.find((x) => x.name === a.name);
      expect(real?.toHit, a.name).toBe(a.toHit);
      expect(real?.damage, a.name).toBe(a.damage);
    }
    expect(d.hp.now, 'момент вечора — поранена, але жива').toBeLessThan(d.hp.max);
    expect(d.force.now).toBeLessThan(d.force.max);
  });

  it('галочка й коментар переживають перезавантаження; зіпсоване сховище не валить сторінку', () => {
    const kept = new Map<string, string>();
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    let choices = loadChoices(store);
    expect(choices).toEqual({});
    choices = withChoice(choices, 'cockpit', { liked: true });
    choices = withChoice(choices, 'cockpit', { note: 'стрілки — так' });
    choices = withChoice(choices, 'hologram', { note: 'задуже мерехтить' });
    choices = withChoice(choices, 'nebula', { liked: false, note: '  ' });
    saveChoices(store, choices);
    // "Reload": a fresh read of the same store.
    const again = loadChoices(store);
    expect(again).toEqual({ cockpit: { liked: true, note: 'стрілки — так' }, hologram: { liked: false, note: 'задуже мерехтить' } });
    expect([...kept.keys()]).toEqual([CHOICES_KEY]);
    kept.set(CHOICES_KEY, '{зламано');
    expect(loadChoices(store)).toEqual({});
    kept.set(CHOICES_KEY, '[1,2]');
    expect(loadChoices(store)).toEqual({});
    kept.set(CHOICES_KEY, '{"cockpit":{"liked":"так","note":5}}');
    expect(loadChoices(store)).toEqual({ cockpit: { liked: false, note: '' } });
  });

  it('підсумок файлом: обрані в порядку огляду, з коментарями, без жодного «найкращого»', () => {
    const when = new Date(2026, 11, 19, 14, 5);
    const looks = [{ id: 'a', name: 'Перший', shader: false }, { id: 'b', name: 'Другий', shader: true }, { id: 'c', name: 'Третій', shader: false }];
    const out = summaryText({ c: { liked: true, note: 'так\nі ще так' }, a: { liked: true, note: '' }, b: { liked: false, note: 'ні' } }, looks, when);
    expect(out).toContain('Збережено: 19.12.2026 14:05');
    expect(out).toContain('Подобається: 2 із 3');
    expect(out.indexOf('01 · Перший (без шейдера)')).toBeLessThan(out.indexOf('03 · Третій (без шейдера)'));
    expect(out).toContain('     і ще так');
    expect(out).toContain('З коментарем, але без галочки:\n  · 02 · Другий (з шейдером)\n     ні');
    expect(summaryText({}, looks, when)).toContain('Галочок ще немає.');
    expect(summaryFileName(when)).toBe('вигляди-підсумок-2026-12-19.txt');
  });

  it('жоден байт огляду не потрапляє в журнал подій: сторінка не має ні сокета, ні протоколу', () => {
    for (const file of sources.filter((f) => /\.tsx?$/.test(f))) {
      const code = readFileSync(file, 'utf8');
      for (const banned of ['WebSocket', '@holotable/protocol', 'connection.js', 'fetch(', 'XMLHttpRequest', 'sendBeacon', 'EventSource']) {
        expect(code.includes(banned), `${file.slice(root.length + 1)}: «${banned}» — огляд не розмовляє з сервером`).toBe(false);
      }
    }
    const page = renderToStaticMarkup(createElement(Gallery, { looks: LOOKS }));
    expect(page).toContain('Забрати підсумок');
    expect((page.match(/type="checkbox"/g) ?? []).length, 'галочка на кожному').toBe(LOOKS.length);
    expect((page.match(/<textarea/g) ?? []).length, 'коментар на кожному').toBe(LOOKS.length);
  });

  it('шейдери чесні: межа щільності пікселів, зупинка поза екраном і у схованій вкладці, повага до «менше руху»', () => {
    expect(PIXEL_CAP).toBeLessThanOrEqual(2);
    expect(canvasSize(400, 600, 3)).toEqual({ width: 400 * PIXEL_CAP, height: 600 * PIXEL_CAP });
    expect(canvasSize(400, 600, 1)).toEqual({ width: 400, height: 600 });
    expect(canvasSize(400, 600, 3, 0.5)).toEqual({ width: 400 * PIXEL_CAP * 0.5, height: 600 * PIXEL_CAP * 0.5 });
    expect(shaderMode({ onScreen: false, pageVisible: true, reducedMotion: false })).toBe('off');
    expect(shaderMode({ onScreen: true, pageVisible: false, reducedMotion: false })).toBe('paused');
    expect(shaderMode({ onScreen: true, pageVisible: true, reducedMotion: true })).toBe('still');
    expect(shaderMode({ onScreen: true, pageVisible: true, reducedMotion: false })).toBe('loop');
    for (const look of LOOKS) {
      const uses = render(look, LOOK_DATA).includes('lk-shader');
      expect(uses, `«${look.name}»: ${look.shader ? 'зветься шейдерним, а <Shader> не має' : 'має <Shader>, а зветься без шейдера'}`).toBe(look.shader);
    }
    // Only shader.tsx draws: a look that ran its own loop would escape every rule above.
    for (const file of [...variantCode, join(LOOKS_DIR, 'Gallery.tsx')]) {
      const code = readFileSync(file, 'utf8');
      const words = [/requestAnimationFrame/, /getContext/, /new Worker/, ...(file.includes('variants') ? [/\bset(?:Timeout|Interval)\s*\(/] : [])];
      for (const banned of words) {
        expect(banned.test(code), `${file.slice(root.length + 1)}: ${String(banned)} — малює лише shader.tsx`).toBe(false);
      }
    }
    for (const file of variantCss) {
      const still = withoutMotionBlocks(readFileSync(file, 'utf8'));
      const moving = [...still.matchAll(/animation(-name)?\s*:\s*([^;}]+)/g)].map((m) => (m[2] as string).trim()).filter((v) => v !== 'none');
      expect(moving, `${file.slice(root.length + 1)}: анімація поза @media (prefers-reduced-motion: no-preference)`).toEqual([]);
    }
  });

  it('стилі варіантів не протікають: кожне правило під .lk-<позначка>, кожна анімація — lk-', () => {
    const ids = new Set(LOOKS.map((l) => l.id));
    for (const file of variantCss) {
      const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      expect(css.includes('@import'), `${file}: @import`).toBe(false);
      expect(css.includes('@font-face'), `${file}: свої шрифти — лише в gallery.css`).toBe(false);
      for (const m of css.matchAll(/@keyframes\s+([\w-]+)/g)) expect(m[1], `${file}: імʼя анімації`).toMatch(/^lk-/);
      const plain = css.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
      for (const m of plain.matchAll(/(^|[{}])\s*([^{}@]+?)\s*\{/g)) {
        for (const selector of (m[2] as string).split(',')) {
          const scope = /^\.lk-([a-z0-9-]+)/.exec(selector.trim())?.[1];
          expect(scope !== undefined && ids.has(scope), `${file.slice(root.length + 1)}: «${selector.trim()}» не під .lk-<позначка варіанта>`).toBe(true);
        }
      }
    }
  });

  it('нічого з мережі — той самий сторож, що в F-114', () => {
    const page = readFileSync(join(root, 'apps', 'web', 'looks.html'), 'utf8');
    for (const file of [...sources, join(root, 'apps', 'web', 'looks.html')]) {
      const body = readFileSync(file, 'utf8');
      expect(body, `${file.slice(root.length + 1)}: адреса в інтернеті`).not.toMatch(/(url\(\s*["']?|src=["']|href=["']|from\s+["']|import\(\s*["'])(https?:)?\/\/[^/'"]/);
    }
    expect(page).toContain('src="/src/looks/main.tsx"');
  });

  it('свій запускач поруч із ТЕСТ-4-ЕКРАНИ, і сторінка є серед зібраних', () => {
    for (const name of ['ВИГЛЯДИ.bat', 'ВИГЛЯДИ.command']) {
      expect(existsSync(join(root, name)), `бракує ${name}`).toBe(true);
      const body = readFileSync(join(root, name), 'utf8');
      expect(body, `${name} відкриває огляд`).toContain('/looks.html');
      expect(body, `${name} не чіпає справжніх сесій`).toContain('HOLOTABLE_DEMO');
    }
    expect(readFileSync(join(root, 'apps', 'web', 'vite.config.ts'), 'utf8')).toContain("'looks.html'");
  });
});
