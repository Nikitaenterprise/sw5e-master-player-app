// Test for F-199. Five evenings' worth of buttons, pressed in a real browser.
//
// The other tests draw a screen into text: they know what is written on it, but not that a
// button can be pressed, that nothing lies on top of it, or that the next screen hears of it.
// Here the demo is open as the owner opens it — the GM and three phones — and a finger does
// what people do at the table. Playwright will not press a button that is hidden, covered or
// still moving, so every press is a check of the layout as well.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Browser, FrameLocator, Locator } from 'playwright-core';
import { browserPath, gone, launch, mustRun, openDemo, panel, photograph, sees, type Stand } from './stand.js';

let browser: Browser;
let stand: Stand;

const button = (where: FrameLocator | Locator, name: string | RegExp): Locator => where.getByRole('button', { name });
const tab = (screen: FrameLocator, name: string): Promise<void> => button(screen.getByRole('navigation'), new RegExp(`^${name}`)).first().click();
/** The character's card on the GM's screen. */
const card = (name: string): Locator => stand.gm.locator('article').filter({ has: stand.gm.locator('h2, h3').filter({ hasText: name }) }).first();
/** The phone's own counter of hit points lost: "+5" is five more lost. */
const lost = (phone: FrameLocator): Locator => phone.locator('.managed .state-row').first();
const hpOnPhone = (phone: FrameLocator): Locator => phone.locator('.st.hp b').first();
const hpOnCard = (name: string): Locator => card(name).locator('.big b').first();
const reads = (what: Locator, value: string | number): Promise<void> => expect.poll(() => what.innerText(), { timeout: 15_000 }).toBe(String(value));

describe.skipIf(browserPath === null && !mustRun)('F-199 кнопки в справжньому браузері, демо 2×2', () => {
  beforeAll(async () => {
    browser = await launch();
  });
  afterAll(() => browser?.close());

  beforeEach(async () => {
    stand = await openDemo(browser);
  });
  afterEach(async ({ task }) => {
    const { faults } = stand;
    if (task.result?.state === 'fail') console.log(`  Знімок екранів: ${await photograph(stand, task.name.split(':')[0] ?? 'test')}`);
    await stand.close();
    expect(faults, 'код екрана падав').toEqual([]);
  });

  it('ХП: майстер тисне «шкода», телефон бачить; гравець лікується — бачить майстер', async () => {
    const before = Number(await hpOnPhone(stand.sandra).innerText());
    await button(card('Сандра'), 'шкода 5').click();
    await reads(hpOnPhone(stand.sandra), before - 5);
    await reads(hpOnCard('Сандра'), before - 5);

    await button(lost(stand.sandra), '-1').click();
    await reads(hpOnPhone(stand.sandra), before - 4);
    await reads(hpOnCard('Сандра'), before - 4);
  });

  it('звʼязок: у гравця зник wifi, він тисне далі — і нічого не пропало, коли wifi повернувся', async () => {
    const before = Number(await hpOnPhone(stand.krinzh).innerText());
    const cut = panel(stand.page, 'Крінж-Дор').getByRole('button');
    await cut.filter({ hasText: 'обірвати wifi' }).click();
    await sees(stand.krinzh.getByText('звʼязку немає'));

    await button(lost(stand.krinzh), '+5').click();
    await button(lost(stand.krinzh), '+1').click();
    await reads(hpOnPhone(stand.krinzh), before - 6);
    await sees(stand.krinzh.getByText('не надіслано: 2'));
    // Meanwhile the GM does not know, and heals somebody else as if nothing had happened.
    await button(card('Сандра'), 'шкода 1').click();
    await reads(hpOnCard('Крінж-Дор'), before);

    await cut.filter({ hasText: 'повернути wifi' }).click();
    await sees(stand.krinzh.getByText('підключено', { exact: true }));
    await reads(hpOnCard('Крінж-Дор'), before - 6);
    await reads(hpOnPhone(stand.krinzh), before - 6);
    await gone(stand.krinzh.getByText('не надіслано'));
  });

  it('бій: майстер почав, гравці кинули ініціативу, хід переходить від одного до іншого', async () => {
    await tab(stand.gm, 'Бій');
    await button(stand.gm, /Почати наземний бій/).click();
    for (const [phone, die] of [[stand.krinzh, 20], [stand.sandra, 2]] as const) {
      await button(phone, /Бій почався/).click();
      await phone.getByLabel('Що випало на d20', { exact: true }).fill(String(die));
      const said = phone.getByLabel(/разом/i);
      if (await said.count() > 0) await said.first().fill(String(die + 1));
      await button(phone, 'ініціатива').first().click();
    }
    await button(stand.gm, /Наступний хід/).click();
    await sees(stand.krinzh.getByText(/Твій хід · раунд 1/));
    await expect.poll(() => stand.sandra.getByText(/Твій хід · раунд/).count()).toBe(0);

    await button(stand.krinzh, 'Хід завершено').first().click();
    await sees(stand.sandra.getByText(/Твій хід · раунд 1/));
    await gone(stand.krinzh.getByText(/Твій хід · раунд/));

    await button(stand.gm, /Завершити бій/).click();
    await button(stand.gm.locator('.end-panel'), /Закінчити бій/).click();
    await gone(stand.sandra.getByText(/Твій хід · раунд/));
    await sees(button(stand.gm, /Почати наземний бій/));
  });

  it('роздатка: лист лише Сандрі — вона читає, інші про нього не знають; забрали — зник', async () => {
    await tab(stand.gm, 'Роздатки');
    const desk = stand.gm.locator('.handout-desk');
    await desk.getByLabel('Назва роздатки').fill('Записка');
    await desk.getByLabel('Текст роздатки').fill('Зустріч біля третього доку.');
    await desk.getByRole('checkbox', { name: 'Сандра' }).check();
    await button(desk, 'надіслати').click();

    await button(stand.sandra, /Нова роздатка/).click();
    await sees(stand.sandra.getByText('Зустріч біля третього доку.'));
    await sees(stand.sandra.getByText('лише тобі'));
    await gone(button(stand.sandra, /Нова роздатка/));
    for (const other of [stand.krinzh, stand.nigra]) expect(await other.getByText('Записка').count()).toBe(0);

    await button(desk, 'прибрати в усіх').click();
    await gone(stand.sandra.getByText('Зустріч біля третього доку.'));
  });

  it('рівень: майстер оголосив, гравець вибрав усе на телефоні, майстер підтвердив — на листі новий рівень', async () => {
    const level = async (): Promise<number> => Number(/ (\d+)/.exec(await stand.sandra.locator('.status-strip').innerText())?.[1]);
    const before = await level();
    const desk = stand.gm.locator('.level-desk');
    for (const who of ['Сандра', 'Крінж-Дор']) await desk.getByRole('checkbox', { name: who }).check();
    await button(desk, 'Оголосити вибраним (2)').click();

    const form = stand.sandra.locator('.level-phone');
    const send = button(form, 'Надіслати майстрові');
    await sees(send);
    expect(await send.isDisabled(), 'поки вибрано не все, надіслати не можна').toBe(true);
    await button(form, /взяти середнє/).click();
    for (let i = 0; await send.isDisabled() && i < 10; i += 1) await form.locator('.level-options input:not(:checked):not(:disabled)').first().check();
    await send.click();
    await sees(form.getByText(/Надіслано майстрові/));
    expect(await level(), 'до підтвердження лист не міняється').toBe(before);

    await button(desk, 'Підтвердити вибраних (1)').click();
    await sees(form.getByText(/Майстер підтвердив/));
    await expect.poll(level).toBe(before + 1);
    await sees(desk.getByText(/Крінж-Дор.*ще думає/));
    expect(await stand.nigra.locator('.level-phone').count(), 'кому не оголошували, той не бачить').toBe(0);
  });
});
