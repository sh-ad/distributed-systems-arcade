import { skipGameIntros } from "./game-intros.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ headless: true });
try {
  for (const base of [process.env.BASE_URL ?? "http://127.0.0.1:5174/", new URL("../dist/arcade.html", import.meta.url).href]) {
    for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      await skipGameIntros(page);
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(base);
      await page.getByTestId("release-start-1").click();
      await page.getByText("Release Manager", { exact: true }).first().waitFor();
      await page.getByRole("button", { name: /Игровой зал/ }).first().click();
      await page.getByTestId("index-start").click();
      const game = page.frameLocator('iframe[title="Index Factory"]');
      await game.getByRole("heading", { name: "Индексы базы данных", exact: true }).waitFor();
      await game.locator('[data-action="scan"]').click();
      assert.equal(await game.locator('.visited').count(), 10);
      await page.screenshot({ path: `/tmp/index-factory-arcade-${base.startsWith("http") ? "vite" : "file"}-${viewport.width}.png` });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.ok(await game.locator('html').evaluate(el => el.scrollWidth <= el.clientWidth));
      for (let month = 1; month <= 12; month++) {
        await game.locator('[data-action="run"]').click();
        await game.getByRole("dialog").waitFor();
        await game.getByRole("dialog").locator('[data-action="next"]').click();
      }
      await game.locator(".annual h1").waitFor();
      assert.equal(await game.locator(".report-columns > div:first-child details").count(), 12);
      assert.ok(await game.locator("html").evaluate(el => el.scrollWidth <= el.clientWidth));
      await game.getByRole("button", {name: "Повторить этот год"}).click();
      await game.locator(".lesson").waitFor();
      await page.getByRole("button", { name: /Игровой зал/ }).click();
      await page.getByTestId("network-start").waitFor();
      await page.getByTestId("network-start").click();
      await page.getByRole("heading", { name: "Найди три отвечающих сервера" }).waitFor();
      assert.deepEqual(errors, []);
      await page.close();
    }
  }
  console.log("Переходы в Release Manager и Index Factory проверены в Vite и автономной сборке на двух размерах.");
} finally {
  await browser.close();
}
