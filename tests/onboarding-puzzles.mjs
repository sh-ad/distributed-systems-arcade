import { skipGameIntros } from "./game-intros.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const entry = new URL(process.env.ARCADE_URL ?? process.env.BASE_URL ?? "../dist/arcade.html", import.meta.url);
const browser = await chromium.launch();

function route(game, level = 1) {
	const url = new URL(entry);
	const params = new URLSearchParams({ game, level: String(level), seed: "1207" });
	if (url.protocol === "file:") url.hash = params.toString();
	else url.search = params.toString();
	return url.href;
}

async function openGame(page, game, level) {
	await page.goto(route(game, level));
	await page.reload();
}

function guideAt(page, step) {
	return page.locator(`[data-testid="first-round-guide"][data-step="${step}"]`).waitFor();
}

try {
	const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
	await skipGameIntros(page);
	const guide = page.getByTestId("first-round-guide");
	const action = (name) => page.locator(`[data-action="${name}"]`).click();
	await openGame(page, "release-manager");
	await guideAt(page, 1);
	for (const viewport of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
		await page.setViewportSize(viewport);
		const firstAction = await page.locator(".rm-actions button").first().boundingBox();
		assert.ok(firstAction && firstAction.y + firstAction.height <= viewport.height);
	}

	await action("email-required");
	await page.getByTestId("release-result").waitFor();
	assert.equal(await guide.count(), 0);
	await page.getByRole("button", { name: /Отменить ход/ }).click();
	await guideAt(page, 1);
	await action("email-add");
	await guideAt(page, 2);
	await page.locator(".rm-added").filter({ hasText: "email" }).waitFor();

	await page.locator(".arcade-back").click();
	await page.getByTestId("release-start-1").click();
	await guideAt(page, 2);
	await action("publish");
	await guideAt(page, 3);
	assert.equal(await page.locator(".rm-device b", { hasText: "v2" }).count(), 1);
	await action("wait");
	await guideAt(page, 3);
	await action("wait");
	await guideAt(page, 4);
	assert.equal(await page.locator(".rm-device b", { hasText: "v2" }).count(), 3);
	await action("email-required");
	await page.locator('[data-testid="release-result"][data-success="true"]').waitFor();
	assert.equal(await guide.count(), 0);
	await openGame(page, "release-manager");
	await page.getByTestId("release-play").waitFor();
	assert.equal(await guide.count(), 0);

	await page.evaluate(() => localStorage.setItem("dsa.network-sweeper.2", JSON.stringify({
		round:1, actions:[], prior:0, best:0, start:Date.now(), end:null,
		board:{triple:0,side:"B",labels:["S1","S2","S3","S4","S5"],used:[0]}
	})));
	await openGame(page, "network-sweeper");
	const server = (node) => page.getByRole("button", { name: new RegExp(`^${node},`) });
	await guideAt(page, 1);
	assert.match(await server("S3").getAttribute("aria-label"), /нет ответа/);
	await page.getByRole("button", { name: "Точка B" }).click();
	await guideAt(page, 2);
	assert.match(await server("S3").getAttribute("aria-label"), /отвечает/);
	await page.getByRole("button", { name: /Подсказка N1/ }).click();
	await guideAt(page, 3);
	assert.equal(await page.locator(".is-neighbor").count(), 3);
	await page.getByRole("button", { name: /Проверить/ }).click();
	await server("S1").click();
	await guideAt(page, 4);
	assert.match(await server("S1").getAttribute("aria-label"), /нет ответа/);
	await page.reload();
	await guideAt(page, 4);
	await page.getByRole("button", { name: /Выбрать/ }).click();
	for (const node of ["S2", "S3", "S5"]) await server(node).click();
	await guideAt(page, 5);
	await page.getByRole("button", { name: /Отправить запись/ }).click();
	await guideAt(page, 4);
	assert.match(await page.locator(".ns-message").innerText(), /Получено ответов: 2 из 3/);
	await server("S5").click();
	await server("S4").click();
	await guideAt(page, 5);
	await page.getByRole("button", { name: /Отправить запись/ }).click();
	await page.getByRole("heading", { name: "Три ответа получены" }).waitFor();
	assert.equal(await guide.count(), 0);
	await page.getByRole("button", { name: "Переиграть" }).click();
	await server("S1").waitFor();
	assert.equal(await guide.count(), 0);
	await page.close();

	const fresh = await browser.newPage();

	await skipGameIntros(fresh);
	await openGame(fresh, "release-manager", 2);
	await fresh.getByTestId("release-play").waitFor();
	assert.equal(await fresh.getByTestId("first-round-guide").count(), 0);
	await openGame(fresh, "release-manager");
	await guideAt(fresh, 1);
	await fresh.getByRole("button", { name: "Пропустить обучение" }).click();
	await fresh.reload();
	await fresh.getByTestId("release-play").waitFor();
	assert.equal(await fresh.getByTestId("first-round-guide").count(), 0);
	await openGame(fresh, "network-sweeper");
	await guideAt(fresh, 1);
	await fresh.getByRole("button", { name: "Пропустить обучение" }).click();
	await fresh.reload();
	await fresh.locator(".ns-board").waitFor();
	assert.equal(await fresh.getByTestId("first-round-guide").count(), 0);
	console.log("Release Manager и Network Sweeper: шаги обучения, ошибки, возврат, победа и пропуск проверены.");
} finally {
	await browser.close();
}
