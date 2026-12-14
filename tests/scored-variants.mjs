import assert from "node:assert/strict";
import {chromium} from "playwright";
import {skipGameIntros} from "./game-intros.mjs";
import routes from "./fixtures/release-routes.json" with {type:"json"};

const browser = await chromium.launch();
try {
	const page = await browser.newPage();
	await skipGameIntros(page);
	page.setDefaultTimeout(6000);
	const errors = [];
	page.on("pageerror", e => errors.push(e.message));
	const open = async (game, level) => {
		const url = new URL("../dist/arcade.html", import.meta.url);
		url.hash = new URLSearchParams({game,level:String(level),seed:"1207"}).toString();
		await page.goto(url.href);
		await page.reload();
	};
	await open("release-manager",5);
	await page.getByTestId("rm-begin").click();
	const signal = page.locator(".rm-signals div").filter({hasText:/подтверждённая запись/});
	const cursor = Number(await signal.locator("dd").innerText());
	const next = cursor + Number((await signal.locator("dt").innerText()).startsWith("Последняя"));
	await page.reload();
	await page.locator('[data-action="offset-'+next+'"]').click();
	for (const action of routes[5]) {
		const button = page.locator('[data-action="'+action+'"]');
		if (await button.count()) await button.click();
	}
	assert.equal(await page.getByTestId("release-result").getAttribute("data-success"), "true");
	await open("index-factory",1);
	const board = page.frameLocator("iframe");
	await board.locator('[data-action="run"]').click();
	await board.locator('dialog [data-action="next"]').click();
	const title = await board.locator(".mission h2").innerText();
	await page.reload();
	assert.equal(await board.locator(".mission h2").innerText(),title);
	for(let month=2;month<=12;month++){
		await board.locator('[data-action="run"]').click();
		await board.locator('dialog [data-action="next"]').click();
	}
	await board.locator('.annual .score-receipt code').waitFor();
	await board.getByRole("button",{name:"Новая партия"}).click();
	await board.locator(".lesson").waitFor();
	await open("batch-blast",4);
	const batchSeed = () => page.evaluate(()=>JSON.parse(sessionStorage.getItem("dsa.session.launch.batch-blast")).seed);
	const seed = await batchSeed();
	await page.getByTestId("bb-pause").click();
	await page.getByRole("button",{name:"Сначала",exact:true}).click();
	await page.getByTestId("bb-field").waitFor();
	assert.notEqual((await batchSeed())%32,seed%32);
	await open("retry-storm",4);
	await page.getByTestId("rs-tool-worker").click();
	await page.getByTestId("rs-slot-0").click();
	await page.reload();
	assert.equal(await page.getByTestId("rs-slot-0").getAttribute("data-tower"),"worker");
	assert.deepEqual(errors,[]);
	console.log("Release Manager: scored handoff and resume; Index Factory: resume and annual receipt; Batch Blast: fresh stream; Retry Storm: restore deployment.");
} finally { await browser.close(); }
