import { skipGameIntros } from "./game-intros.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch();
const home = process.env.BASE_URL ?? "http://127.0.0.1:5173/";
async function assertLevel(page, level, mode = "практика") {
  const target = new URL(page.url());
  assert.equal(target.origin, new URL(home).origin);
  assert.equal(target.searchParams.get("game"), "exactly-once");
  assert.equal(target.searchParams.get("level"), String(level));
  assert.equal(target.searchParams.get("mode"), mode === "испытание" ? "challenge" : null);
  const name = ["Первые платежи", "Перемешанная очередь", "Долгая память"][level - 1];
  await page.getByRole("heading", { name }).waitFor();
}
try {
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport });
    await skipGameIntros(page);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    await page.goto(home);
    await page.getByRole("heading", { name: "Игровой зал" }).waitFor();
    assert.deepEqual(await page.locator(".station-card h2").allTextContents(),
      ["Release Manager", "Index Factory", "Network Sweeper", "Retry Storm", "Batch Blast", "Exactly Once"]);
    assert.equal(await page.locator("body").evaluate(el => getComputedStyle(el).backgroundColor), "rgb(17, 22, 37)");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const station = page.locator(".station-exactly");
    const levels = station.locator("summary").filter({ hasText: /^Уровни$/ });
    await station.getByTestId("hub-start-1").click();
    await assertLevel(page, 1);
    await page.getByTestId("credit").click();
    await page.getByTestId("balance").filter({ hasText: "100 ₽" }).waitFor();
    await page.getByRole("button", { name: "← Игровой зал" }).click();
    await station.getByTestId("exactly-resume").click();
    await assertLevel(page, 1);
    await page.getByTestId("balance").filter({ hasText: "100 ₽" }).waitFor();
    await page.getByRole("button", { name: "← Игровой зал" }).click();
    await levels.click();
    await station.getByTestId("exactly-level-1").click();
    await assertLevel(page, 1);
    assert.equal(await page.getByTestId("balance").innerText(), "0 ₽");
    await page.getByRole("button", {name: "← Игровой зал"}).click();
    for (const level of [2, 3]) {
      await levels.click();
      await station.getByTestId("hub-start-" + level).click();
      await assertLevel(page, level);
      await page.getByTestId("credit").click();
      await page.getByTestId("decision-feedback").waitFor();
      await page.getByRole("button", {name: "← Игровой зал"}).click();
    }
    await levels.click();
    await station.getByRole("button", { name: "Испытание на рекорд" }).click();
    await assertLevel(page, 3, "испытание");
    assert.equal(new URL(page.url()).searchParams.get("seed"), "1207");
    await page.getByTestId("credit").click();
    await page.getByTestId("balance").filter({ hasText: "100 ₽" }).waitFor();
    await page.getByRole("button", { name: "← Игровой зал" }).click();
    await station.getByTestId("exactly-resume").click();
    await assertLevel(page, 3, "испытание");
    await page.getByTestId("balance").filter({ hasText: "100 ₽" }).waitFor();
    assert.equal(await page.getByTestId("next-tick").count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("Проверены шесть карточек, три уровня Exactly Once, испытание, старт заново и продолжение попытки.");
} finally {
  await browser.close();
}
