import { skipGameIntros } from "./game-intros.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const output = process.env.RETRY_OUTPUT ?? "output/playwright/retry-storm";
const entry = new URL(
	process.env.ARCADE_URL ?? process.env.BASE_URL ?? "../dist/arcade.html",
	import.meta.url,
);
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
function route(level) {
	const url = new URL(entry),
		q = new URLSearchParams({
			game: "retry-storm",
			level: String(level),
			seed: "1207",
		});
	if (url.protocol === "file:") url.hash = q.toString();
	else url.search = q.toString();
	return url.href;
}
try {
	for (const [width, height] of [
		[390, 844],
		[1280, 720],
	]) {
		const page = await browser.newPage({
			viewport: { width, height },
			hasTouch: width < 500,
		});
		const errors = [];
		page.on("pageerror", (e) => errors.push(e.message));
		page.on("console", (m) => {
			if (m.type() === "error") errors.push(m.text());
		});
		await skipGameIntros(page);
		await page.clock.install();
		const $ = (id) => page.getByTestId("rs-" + id);
		const press = async (name) => {
			if (width < 500) await $(name).tap();
			else await $(name).click();
		};
		async function install(slot, kind) {
			await press("tool-" + kind);
			await press("slot-" + slot);
			assert.equal(await $("slot-" + slot).getAttribute("data-tower"), kind);
		}
		async function done(useCooling = false) {
			for (
				let i = 0;
				i < 28 && (await $("game").getAttribute("data-phase")) === "running";
				i++
			) {
				if (
					useCooling &&
					(await $("vent").isEnabled()) &&
					(await page
						.locator(".rs-pad")
						.evaluateAll((pads) =>
							pads.some((el) => Number(el.dataset.heat) >= 70),
						))
				)
					await press("vent");
				await page.clock.runFor(1000);
			}
			assert.notEqual(await $("game").getAttribute("data-phase"), "running");
		}
		await page.goto(route(1));
		await $("start").waitFor();
		assert.equal(await page.locator(".rs-kit button").count(), 3);
		assert.equal(await $("credits").innerText(), "8");
		const map = page.locator(".rs-map canvas");
		await page.clock.runFor(100);
		assert(
			await map.evaluate(
				(c) => c.getContext("2d").getImageData(25, 20, 1, 1).data[3] > 0,
			),
		);
		await press("slot-0");
		assert.equal(await $("credits").innerText(), "5");
		await press("sell");
		assert.equal(await $("credits").innerText(), "8");
		await press("slot-0");
		await press("start");
		await page.clock.runFor(400);
		await press("overclock");
		await install(3, "worker");
		assert.equal(await $("credits").innerText(), "1");
		await press("pause");
		const tick = await $("game").getAttribute("data-tick");
		await page.clock.runFor(1100);
		assert.equal(await $("game").getAttribute("data-tick"), tick);
		await press("pause");
		await page.clock.runFor(4100);
		await press("vent");
		await page.screenshot({ path: output + "/field-" + width + ".png" });
		assert(
			await page.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		await done();
		await press("next-wave");
		await install(5, "worker");
		await press("start");
		await done();
		assert.equal(await $("result").getAttribute("data-success"), "true");
		const waitForCode = () => page.waitForFunction(() => /^[0-9A-V]{6}$/.test(document.querySelector(".score-receipt code")?.textContent ?? ""));
		await waitForCode();
		const result = await $("result").innerText();
		assert.match(result, /18 из 18/);
		const finish = Number(await $("game").getAttribute("data-tick"));
		await press("replay");
		const scrub = page.getByRole("slider", { name: "Момент записи" });
		await scrub.fill(String(finish));
		assert.equal(await $("game").getAttribute("data-tick"), String(finish));
		await scrub.fill("1");
		assert.equal(await $("game").getAttribute("data-tick"), "1");
		await press("exit-replay");
		await waitForCode();
		assert.equal(await $("result").innerText(), result);
		await press("next-level");
		await $("start").waitFor();
		assert.equal(await $("game").getAttribute("data-level"), "2");
		assert.equal(await page.locator(".rs-kit button").count(), 6);
		await page.goto(route(3));
		await page.reload();
		await $("start").waitFor();
		assert.equal(await page.locator(".rs-kit button").count(), 8);
		await page.getByRole("button", { name: /Прогноз волны/ }).click();
		await page.getByText(/тяжёлых оригиналов/).waitFor();
		await page.screenshot({ path: output + "/arsenal-" + width + ".png" });
		await press("start");
		await done();
		assert.equal(await $("result").getAttribute("data-success"), "false");
		assert.match(await $("result").innerText(), /Шлюз перегружен/);
		assert.ok(
			Number(
				await $("result")
					.locator("dl div")
					.filter({ hasText: "Повторы от перегрева" })
					.locator("dd")
					.innerText(),
			) > 0,
		);
		await press("restart");
		await install(1, "batch");
		await install(3, "cooler");
		await install(4, "worker");
		await press("start");
		await done(true);
		await press("next-wave");
		await install(5, "worker");
		await press("start");
		await done(true);
		await press("next-wave");
		await press("start");
		await done(true);
		assert.equal(await $("result").getAttribute("data-success"), "true");
		assert.deepEqual(errors, []);
		await page.close();
		console.log(
			"Retry Storm: " +
				width +
				"×" +
				height +
				", восемь модулей, живая постройка, импульсы, проигрыш, победы и запись.",
		);
	}
} finally {
	await browser.close();
}
