import assert from "node:assert/strict";
import { chromium } from "playwright";
import { skipGameIntros } from "./game-intros.mjs";

const base = new URL(
	process.env.BASE_URL ?? "../dist/arcade.html",
	import.meta.url,
);
const browser = await chromium.launch();
try {
	for (const width of [390, 1280]) {
		const page = await browser.newPage({
			viewport: { width, height: width === 390 ? 844 : 720 },
		});
		await skipGameIntros(page, false);
		await page.goto(base.href);
		await page.getByLabel("Имя", {exact: true}).fill("Ирина");
		await page.getByLabel("Фамилия").fill("Ли");
		await page.getByRole("button", {name: "Продолжить", exact: true}).click();
		const errors = [];
		page.on("pageerror", (e) => errors.push(e.message));
		const action = (id) => page.getByTestId(id);
		const back = () =>
			page.getByRole("button", { name: "← Игровой зал" }).click();
		async function start(level, mode) {
			const url = new URL(base);
			url[base.protocol === "file:" ? "hash" : "search"] =
				"game=exactly-once&level=" +
				level +
				"&seed=1207" +
				(mode === "challenge" ? "&mode=challenge" : "");
			await page.goto(url.href);
			await page.reload();
			await action("field").waitFor();
		}
		const codes = [];
		for (const level of [1, 2, 3]) {
			await start(level);
			const seen = new Set();
			let steps = 0;
			while (await action("credit").count()) {
				const id = await action("payment-id").innerText();
				await action(seen.has(id) ? "skip" : "credit").click();
				assert.match(await action("decision-feedback").innerText(), /^Верно/);
				seen.add(id);
				steps++;
				if (steps === 1) {
					assert.equal(await action("credit").count(), 0);
					assert.equal(await action("next-delivery").isVisible(), true);
				}
				await action("next-delivery").click();
			}
			assert.equal(steps, [8, 14, 24][level - 1]);
			assert.equal(await action("result").getAttribute("data-success"), "true");
			const receipt = page.getByRole("region", {name: "Итоги партии"});
			await page.waitForFunction(() => /^[0-9A-V]{6}$/.test(document.querySelector(".score-receipt code")?.textContent ?? ""));
			codes.push(await receipt.locator("code").innerText());
			assert.match(await receipt.innerText(), /Игрок Ирина Ли/);
			assert.match(await receipt.innerText(), /Очки за партию 1000/);
			await page.getByText("Разобрать решения", { exact: false }).click();
			assert.equal(await page.locator(".eo-result li").count(), steps);
			await back();
		}
		await start(3, "challenge");
		let count = 0;
		while (await action("skip").count()) {
			await action("skip").click();
			await action("next-delivery").click();
			count++;
		}
		assert.equal(count, 24);
		assert.equal(await action("result").getAttribute("data-success"), "false");
		assert.match(await action("result").innerText(), /Недополучено — [1-9]/);
		await page.getByRole("button", { name: "Повторить эту очередь" }).click();
		await action("credit").waitFor();
		await back();
		await page.reload();
		await page.getByRole("button", { name: "Рекорды" }).click();
		for (const code of codes) {
			const entry = page.locator(".score-receipt").filter({has: page.getByText(code, {exact:true})});
			await entry.first().waitFor();
			assert.match(await entry.first().innerText(), /Игрок Ирина Ли/);
			assert.match(await entry.first().innerText(), /Запуск.*UTC/);
			assert.match(await entry.first().innerText(), /Время игры/);
		}
		await page
			.getByRole("button", {
				name: /Разобрать.*попытку|Разобрать смену|Разобрать$/,
			})
			.last()
			.click();
		assert.equal(await action("result").getAttribute("data-success"), "false");
		assert.deepEqual(errors, []);
		await page.close();
	}
	console.log(
		"Exactly Once: все три раунда вручную, 24 решения в испытании, проигрыш, журнал и повтор на широком и мобильном экранах.",
	);
} finally {
	await browser.close();
}
