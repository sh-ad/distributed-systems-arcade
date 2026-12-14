import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { skipGameIntros } from "./game-intros.mjs";

const url = new URL(
	process.env.ARCADE_URL ?? "../dist/arcade.html",
	import.meta.url,
);
const out = new URL("../output/playwright/", import.meta.url);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const errors = [],
	requests = [],
	checks = [];
try {
	for (const [width, height] of [
		[1280, 720],
		[1440, 900],
		[390, 844],
	]) {
		const page = await browser.newPage({
			viewport: { width, height },
			hasTouch: width === 390,
		});
		await skipGameIntros(page);
		page.on("pageerror", (e) => errors.push(e.message));
		page.on("request", (r) => {
			if (/^https?:/.test(r.url())) requests.push(r.url());
		});
		await page.goto(url.href);
		const station = page.locator(".station-exactly");
		const id = (k) => page.getByTestId(k);
		for (const level of [1, 2, 3]) {
			await station
				.locator("summary")
				.filter({ hasText: /^Уровни$/ })
				.click();
			await station
				.getByTestId(level === 1 ? "exactly-level-1" : "hub-start-" + level)
				.click();
			await id("credit").waitFor();
			const dest = new URL(page.url());
			assert.equal(dest.protocol, "file:");
			assert.equal(
				new URLSearchParams(dest.hash.slice(1)).get("level"),
				String(level),
			);
			const bottom = await id("credit").boundingBox();
			assert.ok(bottom.y + bottom.height <= height);
			assert.ok(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
			);
			await page.screenshot({
				path: fileURLToPath(
					new URL("live-l" + level + "-" + width + ".png", out),
				),
			});
			const payment = await id("payment-id").innerText();
			await id("credit").click();
			await id("decision-feedback").waitFor();
			await page.reload();
			await id("decision-feedback").waitFor();
			assert.equal(await id("payment-id").innerText(), payment);
			assert.equal(await id("balance").innerText(), "100 ₽");
			await page.getByRole("button", { name: "← Игровой зал" }).click();
			await station.getByTestId("exactly-resume").click();
			await id("next-delivery").click();
			assert.equal(await id("accuracy").innerText(), "1 из 1");
			await page.getByRole("button", { name: "← Игровой зал" }).click();
			checks.push({ width, height, level });
		}
		await page.close();
	}
	assert.deepEqual(errors, []);
	assert.deepEqual(requests, []);
	await writeFile(
		new URL("portable-report.json", out),
		JSON.stringify(
			{ browser: browser.version(), checks, errors, requests },
			null,
			2,
		),
	);
	console.log(
		"Автономный Chrome: три раунда, три размера, reload, продолжение и ноль HTTP-запросов.",
	);
} finally {
	await browser.close();
}
