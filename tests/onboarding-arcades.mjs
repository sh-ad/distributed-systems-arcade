import { skipGameIntros } from "./game-intros.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch();
const bundle = new URL(process.env.ARCADE_URL ?? "../dist/arcade.html", import.meta.url);

async function open(page, game, level = 1) {
	const url = new URL(bundle);
	const route = new URLSearchParams({ game, level: String(level), seed: "1207" });
	if (url.protocol === "file:") url.hash = route.toString();
	else url.search = route.toString();
	await page.goto(url.href);
	await page.reload();
}

async function step(page, number, target) {
	const guide = page.getByTestId("first-round-guide");
	await page.locator(`[data-testid="first-round-guide"][data-step="${number}"]`).waitFor();
	for (const element of [guide, target]) {
		const box = await element.boundingBox();
		const viewport = page.viewportSize();
		assert.ok(box && box.y >= 0 && box.y + box.height <= viewport.height + 1,
			"Подсказка и целевое действие видны без прокрутки");
	}
}

async function checkBatch(page) {
	await open(page, "batch-blast");
	const cannon = page.getByTestId("bb-cannon");
	await step(page, 1, cannon);
	const initialTick = await page.getByTestId("bb-field").getAttribute("data-tick");
	await cannon.tap();
	const gap = page.getByTestId("bb-gap").nth(3);
	await step(page, 2, gap);
	await page.clock.runFor(1500);
	assert.equal(await page.getByTestId("bb-field").getAttribute("data-tick"), initialTick);
	await cannon.tap();
	await step(page, 1, cannon);
	await cannon.tap();
	await gap.tap();
	await page.clock.runFor(220);
	const field = page.getByTestId("bb-field");
	await step(page, 3, field);
	await page.getByTestId("bb-pause").tap();
	await page.getByTestId("first-round-guide").waitFor({ state: "hidden" });
	await page.getByTestId("bb-continue").tap();
	await step(page, 3, field);
	await page.clock.runFor(450);
	assert.equal(await page.getByTestId("bb-processor").getAttribute("data-batch-size"), "3");
	await page.clock.runFor(3500);
	assert.equal(await field.getAttribute("data-cascade"), "2");
	await page.getByTestId("first-round-guide").waitFor({ state: "hidden" });
	await page.reload();
	await page.getByTestId("bb-field").waitFor();
	assert.equal(await page.getByTestId("first-round-guide").count(), 0);
}

async function checkRetry(page) {
	await open(page, "retry-storm");
	const pad = page.getByTestId("rs-slot-0");
	const launch = page.getByTestId("rs-start");
	await step(page, 1, pad);
	await pad.tap();
	await step(page, 2, launch);
	await page.getByTestId("rs-sell").tap();
	await step(page, 1, pad);
	await pad.tap();
	await launch.tap();
	await page.clock.runFor(320);
	const boost = page.getByTestId("rs-overclock");
	await step(page, 3, boost);
	await page.getByTestId("rs-pause").tap();
	await page.getByTestId("first-round-guide").waitFor({ state: "hidden" });
	await page.getByTestId("rs-pause").tap();
	await step(page, 3, boost);
	await boost.tap();
	await page.getByTestId("first-round-guide").waitFor({ state: "hidden" });
	await page.reload();
	await page.getByTestId("rs-slot-0").waitFor();
	assert.equal(await page.getByTestId("first-round-guide").count(), 0);
}

try {
	for (const [width, height] of [[360, 640], [390, 844]]) {
		const page = await browser.newPage({ viewport: { width, height }, hasTouch: true });
		await skipGameIntros(page);
		await page.clock.install();
		await checkBatch(page);
		await checkRetry(page);
		await page.close();
		console.log(`Retry Storm и Batch Blast · ${width}×${height} · действия, пауза и сохранение пройдены`);
	}
	const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
	await skipGameIntros(page);
	await open(page, "retry-storm", 2);
	assert.equal(await page.getByTestId("first-round-guide").count(), 0);
	await open(page, "batch-blast");
	await page.getByRole("button", { name: "Пропустить обучение" }).click();
	await page.reload();
	await page.getByTestId("bb-field").waitFor();
	assert.equal(await page.getByTestId("first-round-guide").count(), 0);
	await page.close();
} finally {
	await browser.close();
}
