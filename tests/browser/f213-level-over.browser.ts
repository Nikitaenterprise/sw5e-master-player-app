// Test for F-213 in a real browser: everyone confirmed at once, and every phone says so.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Browser, FrameLocator, Locator } from 'playwright-core';
import { browserPath, gone, launch, mustRun, openDemo, photograph, sees, type Stand } from './stand.js';

let browser: Browser;
let stand: Stand;
const button = (where: FrameLocator | Locator, name: string | RegExp): Locator => where.getByRole('button', { name });

/** Everything the level asks for, chosen on this phone, and sent to the GM. */
async function choose(phone: FrameLocator): Promise<void> {
  const form = phone.locator('.level-phone');
  const send = button(form, 'Надіслати майстрові');
  await sees(send);
  await button(form, /взяти середнє/).click();
  for (let i = 0; await send.isDisabled() && i < 10; i += 1) await form.locator('.level-options input:not(:checked):not(:disabled)').first().check();
  await send.click();
  await sees(form.getByText(/Надіслано майстрові/));
}

describe.skipIf(browserPath === null && !mustRun)('F-213 телефон каже, чим скінчився рівень', () => {
  beforeAll(async () => {
    browser = await launch();
  });
  afterAll(() => browser?.close());
  beforeEach(async () => {
    stand = await openDemo(browser);
  });
  afterEach(async ({ task }) => {
    const { faults } = stand;
    if (task.result?.state === 'fail') console.log(`  Знімок екранів: ${await photograph(stand, 'F-213')}`);
    await stand.close();
    expect(faults, 'код екрана падав').toEqual([]);
  });

  it('майстер підтвердив обох разом — обидва телефони кажуть «новий рівень», доки гравець не прочитав', async () => {
    const desk = stand.gm.locator('.level-desk');
    for (const who of ['Сандра', 'Крінж-Дор']) await desk.getByRole('checkbox', { name: who }).check();
    await button(desk, 'Оголосити вибраним (2)').click();
    for (const phone of [stand.sandra, stand.krinzh]) await choose(phone);

    await button(desk, 'Підтвердити вибраних (2)').click();
    await sees(button(stand.gm, 'Оголосити рівень усім'));
    for (const phone of [stand.sandra, stand.krinzh]) await sees(phone.getByText('Майстер підтвердив — у тебе новий рівень'));

    await button(stand.sandra.locator('.level-phone'), 'зрозуміло').click();
    await gone(stand.sandra.locator('.level-phone'));
    expect(await stand.krinzh.locator('.level-phone').count(), 'в іншого картка лишилась — він ще не прочитав').toBe(1);
  });

  it('майстер скасував — телефон каже, що в лист нічого не записано', async () => {
    stand.page.on('dialog', (dialog) => void dialog.accept());
    const desk = stand.gm.locator('.level-desk');
    await desk.getByRole('checkbox', { name: 'Нигра' }).check();
    await button(desk, 'Оголосити вибраним (1)').click();
    await sees(button(stand.nigra.locator('.level-phone'), 'Надіслати майстрові'));
    await button(desk, 'Скасувати').click();
    await sees(stand.nigra.getByText('Майстер скасував рівень — у лист нічого не записано'));
  });
});
