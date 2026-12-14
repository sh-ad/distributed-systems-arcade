import { skipGameIntros } from "./game-intros.mjs";
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
const browser = await chromium.launch({ headless: true });
await mkdir('output/playwright', { recursive: true });
try {
  for (const [width, height] of [[360, 640], [390, 844], [1280, 720], [1440, 900]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 500 });
    const page = await context.newPage();
    await skipGameIntros(page);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const url = new URL(process.env.BASE_URL ?? "../dist/arcade.html", import.meta.url);
    url[url.protocol === "file:" ? "hash" : "search"] = "game=network-sweeper&level=8&seed=8";
    await page.goto(url.href);
    const clue = page.getByRole('button', { name: /Подсказка N1/ });
    if (width < 500) await clue.tap(); else { await clue.focus(); await page.keyboard.press('Enter'); }
    const sizes = await page.locator('.ns-board button, .ns-perspectives button, .ns-modes button').evaluateAll(buttons => buttons.map(button => { const r = button.getBoundingClientRect(); return [r.width, r.height]; }));
    assert.equal(sizes.every(([w, h]) => w >= 44 && h >= 44), true);
    assert.equal(await page.locator('.is-neighbor').count(), 3);
    await page.screenshot({ path: `output/playwright/network-${width}-start.png` });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    for (const id of ['S1', 'S2', 'S3']) await page.getByRole('button', { name: new RegExp(`^${id},`) }).click();
    await page.getByRole('button', { name: /Отправить запись/ }).click();
    assert.match(await page.getByRole('status').innerText(), /Получено ответов: 1 из 3/);
    await page.reload();
    assert.match(await page.getByRole('status').innerText(), /Получено ответов: 1 из 3/);
    await page.getByRole('button', { name: 'Точка B' }).click();
    assert.match(await page.locator('.ns-selection').innerText(), /0\/3/);
    await page.getByRole('button', { name: /Проверить/ }).click();
    await page.getByRole('button', { name: /^S1,/ }).click();
    assert.match(await page.getByRole('button', { name: /^S1,/ }).getAttribute('aria-label'), /нет ответа/);
    await page.getByRole('button', { name: /Выбрать/ }).click();
    for (const id of ['S2', 'S3', 'S4']) await page.getByRole('button', { name: new RegExp(`^${id},`) }).click();
    await page.getByRole('button', { name: /Отправить запись/ }).click();
    await page.getByRole('heading', { name: 'Три ответа получены' }).waitFor();
    await page.screenshot({ path: `output/playwright/network-${width}-result.png` });
    assert.equal(await page.locator('.ns-stars').innerText().then(x => x.includes('★☆☆')), true);
    if (width === 1280) {
      const triples = ["125","134","245","123","345","145","235","124","135"];
      for (const [index, triple] of triples.entries()) {
        await page.getByRole("button", {name: "Следующий раунд"}).click();
        if (index === 3) await page.reload();
        const point = index % 2 ? "B" : "A";
        await page.getByRole("button", {name: "Точка " + point}).click();
        for (const digit of triple) await page.getByRole("button", {name: new RegExp("^S" + digit + ",")}).click();
        await page.getByRole("button", {name: /Отправить запись/}).click();
        await page.getByRole("dialog").waitFor();
      }
      await page.getByRole("button", {name: "Начать новую серию"}).click();
    } else {
    await page.getByRole('button', { name: 'Переиграть' }).click();
    }
    assert.equal(await page.getByRole('button', { name: /^S1,/ }).getAttribute('aria-label'), 'S1, неизвестно');
    assert.deepEqual(errors, []);
    console.log(`${width}x${height} passed`);
    await context.close();
  }
} finally { await browser.close(); }
