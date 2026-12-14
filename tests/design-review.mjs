import { skipGameIntros } from "./game-intros.mjs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const routes = [
	"hub",
	"release-manager",
	"index-factory",
	"network-sweeper",
	"retry-storm",
	"batch-blast",
	"exactly-once",
];
const output = new URL("../output/playwright/design-review/", import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
try {
	for (const [width, height] of [
		[1440, 900],
		[390, 844],
		[1280, 720],
	]) {
		const page = await browser.newPage({ viewport: { width, height } });
		await skipGameIntros(page);
		const errors = [];
		const httpRequests = [];
		page.on("request", (request) => {
			if (request.url().startsWith("http") && page.url().startsWith("file:")) {
				httpRequests.push(request.url());
			}
		});
		page.on("pageerror", (e) => errors.push(e.message));
		for (const game of routes) {
			const url = new URL(
				process.env.ARCADE_URL ?? process.env.BASE_URL ?? "../dist/arcade.html",
				import.meta.url,
			);
			if (game !== "hub") {
				const route = new URLSearchParams({ game, level: "1", seed: "1207" });
				if (url.protocol === "file:") url.hash = route.toString();
				else url.search = route.toString();
			}
			await page.goto(url.href);
			await page.reload();
			await page.locator("main").first().waitFor();
			assert.equal(
				await page.locator(".arcade-topbar").count(),
				1,
				game + " shared navigation",
			);
			if (game === "hub") {
				assert.equal(await page.locator(".station-card").count(), 6);
				const artwork = await page
					.locator(".station-preview")
					.evaluateAll(async (covers) => {
						const style = getComputedStyle(covers[0]);
						const atlas = new Image();
						atlas.src = style.backgroundImage.slice(5, -2);
						await atlas.decode();
						await document.fonts.ready;
						return {
							width: atlas.naturalWidth,
							height: atlas.naturalHeight,
							positions: new Set(
								covers.map(
									(cover) => getComputedStyle(cover).backgroundPositionX,
								),
							).size,
							localFont: document.fonts.check("500 16px Tektur"),
						};
					});
				assert.deepEqual(artwork, {
					width: 2880,
					height: 414,
					positions: 6,
					localFont: true,
				});
			}
			if (game === "retry-storm" || game === "batch-blast") {
				await page.waitForFunction(() => {
					const field = document.querySelector("main canvas");
					const ctx = field?.getContext("2d");
					return (
						ctx &&
						ctx.getImageData(field.width >> 1, field.height >> 1, 1, 1)
							.data[3] > 0
					);
				});
			}
			if (game === "exactly-once") {
				await page.getByTestId("field").waitFor();
				await page.getByRole("heading", { name: "Первые платежи" }).waitFor();
			}
			if (game === "index-factory")
				await page.frameLocator("iframe").locator(".lesson").waitFor();
			if (game === "release-manager" && width === 390) {
				const firstAction = await page
					.locator(".rm-actions button")
					.first()
					.boundingBox();
				assert.ok(
					firstAction && firstAction.y + firstAction.height <= height,
					"Первый выбор хода виден на телефоне",
				);
			}
			if (width >= 1000 && game === "batch-blast")
				assert.ok((await page.locator(".bb-field").boundingBox()).width >= 490);
			if (width >= 1000 && game === "network-sweeper")
				assert.ok((await page.locator(".ns-board").boundingBox()).width >= 365);
			assert.ok(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
				game + " overflow",
			);
			await page.screenshot({
				path: fileURLToPath(new URL(game + "-" + width + ".png", output)),
			});
			if (game === "hub") {
				const covers = page.locator(".station-preview");
				for (const [index, route] of routes.slice(1).entries()) {
					const cover = covers.nth(index);
					await cover.scrollIntoViewIfNeeded();
					const box = await cover.boundingBox();
					assert.ok(box);
					await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
					await page.waitForURL((target) => {
						const params = target.protocol === "file:"
							? new URLSearchParams(target.hash.slice(1))
							: target.searchParams;
						return params.get("game") === route;
					});
					await page.locator(".arcade-back").click();
					await page.locator(".station-grid").waitFor();
				}
			}
			if (width === 390 && game === "release-manager") {
				await page.locator('[data-action="email-required"]').click();
				const incident = page.getByTestId("release-result");
				await incident.scrollIntoViewIfNeeded();
				assert.match(await incident.innerText(), /Пакет остановлен/);
				await page.screenshot({
					path: fileURLToPath(
						new URL("release-manager-incident-390.png", output),
					),
				});
			}
			if (width === 390 && game === "index-factory") {
				const frame = page.frameLocator("iframe");
				for (let month = 1; month <= 12; month++) {
					await frame.locator('[data-action="run"]').click();
					await frame
						.getByRole("dialog")
						.locator('[data-action="next"]')
						.click();
				}
				await frame.locator(".annual h1").waitFor();
				await page.screenshot({
					path: fileURLToPath(new URL("index-factory-annual-390.png", output)),
				});
			}
		}
		assert.deepEqual(errors, []);
		assert.deepEqual(httpRequests, []);
		await page.close();
	}
	console.log(
		"Зал и шесть игр проверены на трёх размерах, ошибок страницы и переполнения нет.",
	);
} finally {
	await browser.close();
}
