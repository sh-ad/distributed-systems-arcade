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
    const groups = [[0,1,2],[0,2,3],[1,2,4],[2,3,4]];
    let previous = null;
    for (let turn = 0; turn < (width === 1280 ? 11 : 2); turn++) {
      const buttons = page.locator(".ns-node");
      const labels = await buttons.locator("strong").allTextContents();
      for (const point of ["A","B"]) {
        await page.getByRole("button",{name:"Точка " + point}).click();
        const counts = (await page.locator(".ns-clue strong").allTextContents()).map(Number);
        const candidates = Array.from({length:32}, (_, mask) => labels.map((_, i) => Boolean(mask & (1 << i))))
          .filter(bits => groups.every((g, i) => g.filter(j => !bits[j]).length === counts[i]));
        const center = await buttons.nth(2).getAttribute("aria-label");
        let matches = candidates.filter(bits => bits[2] === center.includes("подтверждено: отвечает"));
        if (!matches.some(bits => bits.filter(Boolean).length === 3)) continue;
        if (matches.length > 1) {
          const idx = labels.findIndex((_, i) => matches.some(bits => bits[i] !== matches[0][i]));
          await page.locator('[data-mode="probe"]').click();
          await buttons.nth(idx).click();
          const yes = (await buttons.nth(idx).getAttribute("aria-label")).includes("подтверждено: отвечает");
          matches = matches.filter(bits => bits[idx] === yes);
        }
        assert.equal(matches.length,1);
        const indices = labels.map((_,i)=>i).filter(i=>matches[0][i]);
        const names = indices.map(i=>labels[i]).sort().join();
        if (previous) {
          assert.notEqual(names, previous.names);
          assert.notEqual(indices.join(), previous.positions);
        }
        previous = { names, positions: indices.join() };
        await page.locator('[data-mode="select"]').click();
        await buttons.nth(indices[0]).click();
        await page.reload();
        assert.deepEqual(await buttons.locator("strong").allTextContents(), labels);
        assert.match(await buttons.nth(indices[0]).getAttribute("aria-label"), /выбран/);
        for (const i of indices.slice(1)) await buttons.nth(i).click();
        await page.getByRole("button",{name:/Отправить запись/}).click();
        break;
      }
      const dialog = page.getByRole("dialog");
      await dialog.getByText("Три ответа получены").waitFor();
      const next = width !== 1280 ? "Переиграть" : turn === 9 ? "Начать новую серию" : "Следующий раунд";
      await dialog.getByRole("button",{name:next}).click();
    }
    assert.deepEqual(errors, []);
    console.log(`${width}x${height} passed`);
    await context.close();
  }
} finally { await browser.close(); }
