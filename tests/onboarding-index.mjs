import { skipGameIntros } from "./game-intros.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const home = process.env.BASE_URL || new URL("../dist/arcade.html", import.meta.url).href;
const key = "dsa.guide.1.index-factory";
const browser = await chromium.launch();

async function openStation(page) {
	await page.goto(home);
	await page.getByTestId("index-start").click();
	const game = page.frameLocator('iframe[title="Index Factory"]');
	await game.locator(".lesson").waitFor();
	return game;
}

async function step(game, number) {
	const guide = game.getByRole("region", { name: "Обучение" });
	await guide.waitFor();
	assert.equal(await guide.getAttribute("data-testid"), "first-round-guide");
	assert.equal(await guide.getAttribute("data-step"), String(number));
	return guide;
}

async function assertDismissed(game) {
	assert.equal(await game.getByTestId("first-round-guide").count(), 0);
	assert.equal(await game.locator("html").evaluate((_el, key) => localStorage.getItem(key), key), "done");
}

try {
	for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 720 }]) {
		const page = await browser.newPage({ viewport });
		await skipGameIntros(page);
		const errors = [];
		page.on("pageerror", (error) => errors.push(error.message));
		let game = await openStation(page);
		let guide = await step(game, 1);
		await guide.getByRole("button", { name: "Найти товар" }).click();
		guide = await step(game, 2);
		assert.equal(await game.locator(".visited").count(), 10);

		await guide.getByRole("button", { name: "Построить индекс" }).click();
		const dialog = game.getByRole("dialog");
		await dialog.getByRole("button", { name: "Применить индекс" }).click();
		guide = await step(game, 3);
		await guide.getByRole("button", { name: "Повторить поиск" }).click();
		guide = await step(game, 4);
		const comparisons = await game.locator(".visited").count();
		assert.ok(comparisons > 0 && comparisons < 10);
		assert.match(await guide.getByRole("status").innerText(), new RegExp("10 строк.*" + comparisons + " сравнений"));
		await guide.getByRole("button", { name: "Обновить цену" }).click();
		assert.match(await game.locator(".found b").innerText(), /5\s?490/);
		assert.match(await game.locator(".lesson-foot").innerText(), /Обновлены индексы: B\+Tree · products \(price\)/i);
		await assertDismissed(game);

		game = await openStation(page);
		await assertDismissed(game);
		await game.locator("[data-action=run]").click();
		await game.getByRole("dialog").locator("[data-action=next]").click();
		await game.getByText(/Февраль · I квартал · месяц 2 из 12/).waitFor();
		assert.deepEqual(errors, []);
		await page.close();
	}
	const page = await browser.newPage();
	await skipGameIntros(page);
	let game = await openStation(page);
	await (await step(game, 1)).getByRole("button", { name: "Пропустить обучение" }).click();
	await assertDismissed(game);
	game = await openStation(page);
	await assertDismissed(game);
	await game.locator("[data-action=scan]").click();
	assert.equal(await game.locator(".visited").count(), 10);
	await page.close();

	const bypass = await browser.newPage();

	await skipGameIntros(bypass);
	game = await openStation(bypass);
	await step(game, 1);
	await game.locator("[data-action=run]").click();
	await game.getByRole("dialog").waitFor();
	await assertDismissed(game);
	await bypass.close();

	const restricted = await browser.newPage();

	await skipGameIntros(restricted);
	await restricted.addInitScript(() => {
		if (window.parent !== window) {
			Object.defineProperty(window, "localStorage", {
				get() { throw new DOMException("Storage disabled", "SecurityError"); },
			});
		}
	});
	game = await openStation(restricted);
	await (await step(game, 1)).getByRole("button", {name: "Пропустить обучение"}).click();
	await game.locator("[data-action=restart]").click();
	await game.getByRole("dialog").locator("[data-action=retry]").click();
	assert.equal(await game.getByTestId("first-round-guide").count(), 0);
	await restricted.close();
	console.log("Index Factory: четыре действия, сравнение стоимости, повторный вход, пропуск, досрочное закрытие месяца и отключённое хранилище проверены.");
} finally {
	await browser.close();
}
