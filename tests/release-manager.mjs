import { skipGameIntros } from "./game-intros.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import routes from "./fixtures/release-routes.json" with { type: "json" };
const home = process.env.BASE_URL ?? "http://127.0.0.1:5173/";
const output = fileURLToPath(new URL("../output/playwright/", import.meta.url));
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
try {
	const page = await browser.newPage({
		viewport: { width: 1280, height: 720 },
	});
	await skipGameIntros(page);
	const errors = [];
	page.on("pageerror", (e) => errors.push(e.message));
	page.on("console", (m) => {
		if (m.type() === "error") errors.push(m.text());
	});
	const action = (id) => page.locator('[data-action="' + id + '"]').click();
	const undo = () => page.getByRole("button", { name: /Отменить ход/ }).click();
	const nextLevel = () => page.getByRole("button", { name: /Следующий релиз/ }).click();
	const back = () => page.getByRole("button", { name: /← Игровой зал/ }).click();
	const timer = page.getByTestId("rm-timer");
	const begin = page.getByTestId("rm-begin");
	async function seconds() {
		const match = (await timer.innerText()).match(/(\d+):(\d{2})/);
		assert.ok(match, "Секундомер доступен игроку");
		return Number(match[1]) * 60 + Number(match[2]);
	}
	const win = async () => {
		await page.getByTestId("release-result").waitFor();
		assert.equal(
			await page.getByTestId("release-result").getAttribute("data-success"),
			"true",
		);
	};
	await page.goto(home);
	await page.getByTestId("release-start-1").click();
	await page.getByText("Такт 00", { exact: true }).waitFor();
	await page.clock.install();
	await page.clock.fastForward(60000);
	await page.getByText("Такт 00", { exact: true }).waitFor();
	await page.locator('[data-action="email-required"]').focus();
	await page.keyboard.press("Enter");
	assert.match(
		await page.locator(".rm-verdict").innerText(),
		/Обратная совместимость/,
	);
	assert.equal(
		JSON.parse(await page.locator(".rm-verdict pre").innerText()).email,
		undefined,
	);
	await undo();
	await action("publish");
	assert.match(
		await page.locator(".rm-verdict").innerText(),
		/Прямая совместимость/,
	);
	assert.match(
		JSON.parse(await page.locator(".rm-verdict pre").innerText()).email,
		/@/,
	);
	await undo();
	await action("email-add");
	await action("publish");
	await page.screenshot({ path: output + "release-manager-1280x720.png" });
	await page.getByRole("button", { name: /← Игровой зал/ }).click();
	await page.getByRole("button", { name: "Продолжить релиз 1" }).click();
	await page.getByText("Такт 02", { exact: true }).waitFor();
	for (const id of ["wait", "wait", "email-required"]) await action(id);
	await win();
	await page.screenshot({ path: output + "release-manager-win-1280x720.png" });
	await page.getByRole("button", { name: "Следующий релиз →" }).click();
	for (const id of ["names-add", "names-default"]) await action(id);
	assert.match(
		await page.locator(".rm-verdict").innerText(),
		/Сохранность данных/,
	);
	await undo();
	for (const id of [
		"names-adapter",
		"publish",
		"wait",
		"names-drop",
		"locale-default",
		"locale-required",
	])
		await action(id);
	await win();
	await page.getByRole("button", { name: "Следующий релиз →" }).click();
	await page.setViewportSize({ width: 1440, height: 900 });
	for (const id of [
		"bridge-A",
		"bridge-B",
		"parcel-type",
		"publish",
		"enum-expand",
		"final-A",
		"flag-on",
	])
		await action(id);
	assert.match(
		await page.locator(".rm-verdict").innerText(),
		/Прямая совместимость/,
	);
	assert.equal(
		JSON.parse(await page.locator(".rm-verdict pre").innerText()).state,
		"pickup",
	);
	await page.screenshot({ path: output + "release-manager-1440x900.png" });
	await undo();
	for (const id of [
		"response-adapter",
		"final-B",
		"flag-on",
		"rollback-A",
		"final-A",
	])
		await action(id);
	await win();
	let previousLimit = Infinity;
	for (let level = 4; level <= 10; level++) {
		await nextLevel();
		await begin.waitFor();
		assert.equal(new URL(page.url()).searchParams.get("level"), String(level));
		if (level === 4 || level === 10) {
			await page.clock.fastForward(240_000);
			assert.equal(await page.getByTestId("release-result").count(), 0);
		}
		if (level === 10) await page.setViewportSize({ width: 390, height: 844 });
		await begin.click();
		const limit = await seconds();
		assert.ok(limit > 0 && limit < previousLimit, "Каждое окно релиза короче предыдущего");
		previousLimit = limit;
		if (level === 4) {
			await action("wait");
			await page.clock.fastForward(10_000);
			await undo();
			assert.ok((await seconds()) <= limit - 10);
			await back();
			await page.getByRole("button", { name: "Продолжить релиз 4" }).click();
			await page.reload();
			assert.ok((await seconds()) <= limit - 10);
			await action("wait");
		}
		if (level === 7) {
			await page.setViewportSize({ width: 1280, height: 720 });
			await page.screenshot({ path: output + "release-campaign-1280.png" });
			await page.setViewportSize({ width: 1440, height: 900 });
			await page.screenshot({ path: output + "release-campaign-1440.png" });
		}
		if (level === 10) {
			await page.clock.fastForward((limit - 5) * 1000);
			assert.ok((await seconds()) <= 5);
			assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
			await page.screenshot({ path: output + "release-campaign-390.png" });
			await page.clock.fastForward(6_000);
			await page.locator('[data-testid="release-result"][data-status="timeout"]').waitFor();
			assert.equal(await page.locator(".rm-actions button:enabled").count(), 0);
			await page.reload();
			await page.locator('[data-testid="release-result"][data-status="timeout"]').waitFor();
			await page.getByRole("button", { name: /Начать заново/ }).click();
			await begin.click();
			assert.ok((await seconds()) >= limit - 1);
		}
		for (const id of routes[level]) {
			if (level === 10) await page.clock.fastForward(4_000);
			await action(id);
		}
		await win();
		if (level === 10) assert.ok((await seconds()) > 0 && (await seconds()) <= 9);
	}
	assert.equal(await page.getByRole("button", { name: /Следующий релиз/ }).count(), 0);
	await page.clock.fastForward(60_000);
	await page.reload();
	await win();
	await back();
	await page.getByRole("button", { name: "Рекорды", exact: true }).click();
	assert.equal(await page.locator(".archive article").count(), 10);
	const score = page.getByTestId("release-campaign-score");
	const total = () => score.locator("strong").innerText().then((t) => Number(t.split("/")[0].replace(/\s/g, "")));
	const firstScore = await total();
	assert.ok(firstScore > 0 && firstScore < 10_000);
	await page.getByRole("button", { name: "Играть", exact: true }).click();
	assert.equal(await page.locator(".station-release summary").count(), 0);
	await page.goto(new URL("?game=release-manager&level=4&seed=1207", home).href);
	await begin.click();
	for (const id of routes[4]) await action(id);
	await win();
	await back();
	await page.getByRole("button", { name: "Рекорды", exact: true }).click();
	assert.equal(await total(), firstScore + 50);
	assert.equal(await page.locator(".archive article").count(), 10);
	// Exercise the distributable entry independently, without an HTTP server.
	await page.goto(new URL("../dist/arcade.html#game=release-manager&level=10&seed=42", import.meta.url).href);
	await begin.click();
	assert.equal(new URL(page.url()).protocol, "file:");
	await action(routes[10][0]);
	await page.reload();
	await page.getByText("Такт 01", { exact: true }).waitFor();
	for (const id of routes[10].slice(1)) await action(id);
	await win();
	await back();
	await page.getByTestId("release-start-1").waitFor();
	assert.deepEqual(errors, []);
	console.log(
		"Release Manager: 10 побед, инциденты, таймаут и перезапуск, сокращение окон, undo, возобновление, общий счёт и улучшение рекорда, desktop/mobile, победа в file://.",
	);
} finally {
	await browser.close();
}
