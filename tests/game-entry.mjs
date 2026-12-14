import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const home = process.env.BASE_URL ?? new URL("../dist/arcade.html", import.meta.url).href;
const output = new URL("../output/playwright/game-entry/", import.meta.url);
await mkdir(output, { recursive: true });
const games = [
	["release-manager", "release-start-1", "Release Manager", "4.1"],
	["index-factory", "index-start", "Index Factory", "3.1"],
	["network-sweeper", "network-start", "Network Sweeper", "8.2"],
	["retry-storm", "rs-hub", "Retry Storm", "1.2"],
	["batch-blast", "batch-start-1", "Batch Blast", "11.1"],
	["exactly-once", "hub-start-1", "Exactly Once", "11.3"],
];
function route(game) {
	const url = new URL(home);
	const path = new URLSearchParams({game, level:"1", seed:"1207"}).toString();
	if (url.protocol === "file:") url.hash = path;
	else url.search = path;
	return url.href;
}
async function register(page) {
	await page.getByLabel("Имя", {exact:true}).fill("Ирина");
	await page.getByLabel("Фамилия").fill("Ли");
	await page.getByRole("button", {name:"Продолжить",exact:true}).click();
}
const browser = await chromium.launch();
try {
	for (const [width,height] of [[360,640],[390,844],[1280,720],[1440,900]]) {
		const page = await browser.newPage({ viewport:{width,height}, hasTouch:width < 500 });
		page.setDefaultTimeout(7000);
		const errors = [];
		page.on("pageerror", e => errors.push(e.message));
		const help = page.getByRole("button", {name:"Как играть",exact:true});
		const intro = page.getByTestId("game-intro");
		await page.goto(home);
		await register(page);
		for (const [slug, id, name, chapter] of games) {
			await page.getByTestId(id).click();
			await intro.waitFor();
			assert.equal(await intro.getAttribute("data-game"), slug);
			assert.equal(await intro.locator("h1").innerText(), name);
			assert.ok((await intro.getByRole("region",{ name:"Главы книги" }).innerText()).includes(chapter));
			assert.equal(await intro.getByRole("listitem").count(),2);
			const fits = await intro.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().width <= innerWidth);
			assert.ok(fits, slug);
			if (slug === "index-factory") assert.equal(await page.locator("iframe").count(), 0);
			if (slug === "batch-blast") assert.equal(await page.getByTestId("bb-field").count(), 0);
			if (slug === "retry-storm") assert.equal(await page.getByTestId("rs-start").count(), 0);
			if (slug === "retry-storm" || slug === "exactly-once")
				await page.screenshot({path:fileURLToPath(new URL(slug+"-"+width+".png",output))});
			await intro.getByRole("button",{name:"Начать игру"}).click();
			await help.click();
			await intro.getByRole("button",{name:"Вернуться к игре"}).waitFor();
			await page.keyboard.press("Escape");
			assert.equal(await intro.count(),0);
			assert.ok(await help.evaluate(el=>el===document.activeElement));
			assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+" ширина");
			await page.locator(".arcade-back").click();
		}
		await page.goto(route("release-manager"));
		await help.waitFor();
		assert.equal(await intro.count(),0);
		await page.close();
		assert.deepEqual(errors, []);
		console.log(width+"×"+height+": шесть игр, вводные окна, главы, повторная справка, Escape, фокус, запоминание.");
	}
	const direct = await browser.newPage();
	await direct.addInitScript(() => localStorage.setItem("dsa.guide.1.batch-blast", "done"));
	await direct.goto(route("batch-blast"));
	await register(direct);
	await direct.getByTestId("game-intro").waitFor();
	await direct.getByRole("button",{name:"В игровой зал",exact:true}).click();
	await direct.getByTestId("batch-start-1").click();
	await direct.getByRole("button",{name:"Начать игру"}).click();
	await direct.getByTestId("first-round-guide").waitFor();
	await direct.close();
} finally { await browser.close(); }
