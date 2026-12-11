// Test for F-151. A printed page never spills onto a page of its own without a header.
//
// The owner's check: print Anam's and Nigra's full sheets — Anam's abilities page and
// Nigra's profile page are one page each, with the header on top and the footer at the bottom; no
// page with a few lines and nothing else. Before, both came out about 30mm taller than A4
// and the browser cut them. So: a page that is too tall shrinks in proportion to fit,
// never below 85% (below that the text is cramped — then the browser may still cut it,
// as before), never back up, and each measurement moves it at least a step, so it settles;
// and every printed page is the paper kit's Sheet, the one that measures itself.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { MIN_FIT, SHEET_MM, Sheet, fitScale } from '../apps/web/src/paper.js';

const web = join(import.meta.dirname, '..', 'apps', 'web', 'src');

describe('F-151 аркуш не вилазить на зайву сторінку', () => {
  it('аркуш, що влазить, не міняється', () => {
    expect(fitScale(SHEET_MM, 1)).toBe(1);
    expect(fitScale(200, 1)).toBe(1);
    expect(fitScale(SHEET_MM + 0.4, 0.95), 'округлення браузера — не привід').toBe(0.95);
  });

  it('вищий за A4 стискається пропорційно: «Здібності» Анам (326,9 мм) — до 90 %', () => {
    expect(fitScale(326.9, 1)).toBe(0.9);
    expect(fitScale(325.4, 1)).toBe(0.9);
    expect(fitScale(299, 1)).toBe(0.98);
  });

  it('не дрібніше за 85 % — далі текст тісний', () => {
    expect(MIN_FIT).toBe(0.85);
    expect(fitScale(600, 1)).toBe(MIN_FIT);
    expect(fitScale(400, MIN_FIT), 'на межі — лишається, як є').toBe(MIN_FIT);
  });

  it('кожен вимір або лишає, або зменшує хоч на крок — тож аркуш зупиняється, а не гойдається', () => {
    expect(fitScale(297, 0.9)).toBe(0.89);
    let scale = 1;
    let height = 340;
    for (let i = 0; i < 40 && fitScale(height, scale) !== scale; i++) {
      const next = fitScale(height, scale);
      expect(next).toBeLessThan(scale);
      height = height * (next / scale) + 3; // the text reflows a little worse than in proportion
      scale = next;
    }
    expect(fitScale(height, scale)).toBe(scale);
  });

  it('на сервері (до виміру) аркуш — звичайна сторінка A4 без масштабу', () => {
    const html = renderToStaticMarkup(createElement(Sheet, null, 'x'));
    expect(html).toBe('<article class="paper paper-sheet">x</article>');
  });

  it('кожна друкована сторінка — це Sheet із набору, а не своя розмітка', () => {
    const own = readdirSync(web).filter((f) => f.endsWith('.tsx') && f !== 'paper.tsx')
      .filter((f) => /className="[^"]*paper-sheet/.test(readFileSync(join(web, f), 'utf8')));
    expect(own, 'сторінка в обхід Sheet не міряє себе й може вилізти').toEqual([]);
  });
});
