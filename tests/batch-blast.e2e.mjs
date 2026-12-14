import { skipGameIntros } from "./game-intros.mjs";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
const base = process.env.BASE_URL ?? "http://127.0.0.1:5173/";
const output = fileURLToPath(
	new URL("../output/playwright/batch-blast/", import.meta.url),
);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const errors = [],
	external = [],
	checks = [];
const testId = (page, id) => page.getByTestId("bb-" + id);
const capture = (page, name) =>
	page.screenshot({ path: output + name + ".png" });
async function open(level, width, height, reduced = false) {
	const page = await browser.newPage({
		viewport: { width, height },
		hasTouch: width <= 430,
		isMobile: width <= 430,
		reducedMotion: reduced ? "reduce" : "no-preference",
	});
	await skipGameIntros(page);
	page.on("pageerror", (e) => errors.push(e.message));
	page.on("console", (m) => {
		if (m.type() === "error") errors.push(m.text());
	});
	page.on("request", (r) => {
		if (
			/^https?:/.test(r.url()) &&
			new URL(r.url()).origin !== new URL(base).origin
		)
			external.push(r.url());
	});
	await page.clock.install({ time: new Date("2026-01-01T12:00:00Z") });
	await page.clock.pauseAt(new Date("2026-01-01T12:00:02Z"));
	const url = new URL(base);
	const route = "game=batch-blast&level=" + level + "&seed=1207";
	if (url.protocol === "file:") url.hash = route;
	else url.search = route;
	await page.goto(url.href);
	await testId(page, "field").waitFor({ timeout: 5000 });
	await page.clock.runFor(48);
	return page;
}
async function geometry(page) {
	const measured = await page.evaluate(() => {
		const rect = (el) => {
			const r = el.getBoundingClientRect();
			return {
				left: r.left,
				right: r.right,
				top: r.top,
				bottom: r.bottom,
				width: r.width,
				height: r.height,
			};
		};
		const boxes = [...document.querySelectorAll(".bb-hit")].map(rect);
		return {
			w: innerWidth,
			h: innerHeight,
			scrollW: document.documentElement.scrollWidth,
			hint: rect(document.querySelector(".bb-hint")).bottom,
			boxes,
		};
	});
	assert.equal(measured.w, measured.scrollW);
	assert(measured.hint <= measured.h + 1, JSON.stringify(measured));
	for (const [i, b] of measured.boxes.entries()) {
		assert(
			b.width >= 44 &&
				b.height >= 44 &&
				b.left >= -1 &&
				b.right <= measured.w + 1,
			JSON.stringify(b),
		);
		for (const other of measured.boxes.slice(i + 1)) {
			assert(
				b.right <= other.left + 0.01 ||
					other.right <= b.left + 0.01 ||
					b.bottom <= other.top + 0.01 ||
					other.bottom <= b.top + 0.01,
				"ambiguous touch zones",
			);
		}
	}
	checks.push({
		viewport: [measured.w, measured.h],
		targets: measured.boxes.length,
	});
}
async function center(loc) {
	const b = await loc.boundingBox();
	assert(b);
	return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}
async function mobileTutorial() {
	const p = await open(1, 360, 640);
	await geometry(p);
	assert.equal(await testId(p, "chip").count(), 6);
	await capture(p, "start-360x640");
	const cannon = testId(p, "cannon");
	const shotId = await cannon.getAttribute("data-id");
	await testId(p, "swap").tap();
	assert.notEqual(await cannon.getAttribute("data-id"), shotId);
	await p.keyboard.press("x");
	assert.equal(await cannon.getAttribute("data-id"), shotId);
	const cp = await center(cannon);
	const cdp = await p.context().newCDPSession(p);
	const touch = (type, point) =>
		cdp.send("Input.dispatchTouchEvent", {
			type,
			touchPoints: point ? [{ ...point, id: 1 }] : [],
		});
	const first = await center(testId(p, "chip").first());
	await touch("touchStart", cp);
	await touch("touchMove", first);
	await touch("touchMove", cp);
	await touch("touchEnd");
	assert.equal(await testId(p, "gap").count(), 0);
	await cannon.tap();
	await geometry(p);
	await capture(p, "aim-360x640");
	const gp = await center(testId(p, "gap").nth(3));
	await cannon.tap();
	await p.clock.runFor(9000);
	assert.equal(await testId(p, "field").getAttribute("data-tick"), "0");
	await touch("touchStart", cp);
	await touch("touchMove", gp);
	await touch("touchEnd");
	await p.clock.runFor(290);
	assert.equal(await testId(p, "field").getAttribute("data-matching"), "1");
	await capture(p, "matched-360x640");
	await p.clock.runFor(500);
	assert.equal(await testId(p, "field").getAttribute("data-matching"), "2");
	assert.equal(
		await testId(p, "processor").getAttribute("data-batch-size"),
		"3",
	);
	await capture(p, "cascade-360x640");
	await testId(p, "pause").tap();
	const before = await testId(p, "field").getAttribute("data-tick");
	await p.clock.runFor(1900);
	assert.equal(await testId(p, "field").getAttribute("data-tick"), before);
	await testId(p, "continue").click({ force: true });
	await p.clock.runFor(3500);
	assert.equal(await testId(p, "field").getAttribute("data-cascade"), "2");
	assert.match(await testId(p, "hud").innerText(), /✓ 6/);
	await p.keyboard.press("s");
	assert((await testId(p, "gap").count()) > 0);
	const activeShot = await cannon.getAttribute("data-id");
	await p.getByRole("button", { name: "Как играть", exact: true }).tap();
	await p.getByTestId("game-intro").waitFor();
	const rulesTick = await testId(p, "field").getAttribute("data-tick");
	await p.keyboard.press("s");
	await p.keyboard.press("x");
	await p.clock.runFor(2400);
	assert.equal(await testId(p, "gap").count(), 0);
	assert.equal(await cannon.getAttribute("data-id"), activeShot);
	assert.equal(await testId(p, "field").getAttribute("data-tick"), rulesTick);
	await p.getByRole("button", { name: "Вернуться к игре" }).tap();
	await p.clock.runFor(250);
	assert(
		Number(await testId(p, "field").getAttribute("data-tick")) >
			Number(rulesTick),
	);
	await p.evaluate(() => {
		Object.defineProperty(document, "hidden", {
			configurable: true,
			get: () => true,
		});
		document.dispatchEvent(new Event("visibilitychange"));
	});
	const hiddenTick = await testId(p, "field").getAttribute("data-tick");
	await p.clock.runFor(10000);
	assert.equal(await testId(p, "field").getAttribute("data-tick"), hiddenTick);
	await p.evaluate(() => {
		delete document.hidden;
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await testId(p, "continue").click({ force: true });
	await p.clock.runFor(130);
	assert(
		Number(await testId(p, "field").getAttribute("data-tick")) <=
			Number(hiddenTick) + 1,
	);
	await p.close();
}
async function win(level) {
	const page = await open(level, 390, 844, true);
	let active = 0;
	for (let i = 0; i < 450; i++) {
		if (await testId(page, "result").count()) break;
		const choice = await page.evaluate(() => {
			const chips = [...document.querySelectorAll(".bb-chip-hit")].map(
				(el) => ({
					id: el.dataset.id,
					group: el.dataset.group,
					deadline: +el.dataset.deadline,
				}),
			);
			const cannon = document.querySelector(".bb-cannon");
			const tick = Number(document.querySelector(".bb-field")?.dataset.tick);
			const runs = [];
			for (const chip of chips) {
				if (runs.at(-1)?.group === chip.group) runs.at(-1).chips.push(chip);
				else runs.push({ group: chip.group, chips: [chip] });
			}
			const ordered = runs
				.map((r) => ({
					...r,
					due: Math.min(...r.chips.map((c) => c.deadline)),
				}))
				.sort((a, b) => a.due - b.due || b.chips.length - a.chips.length);
			const chosen =
				ordered.find((r) => r.due - tick < 26 || r.chips.length >= 2) ??
				ordered[0];
			return {
				shot: !cannon?.disabled && cannon?.dataset.id,
				slot: chips.findIndex((c) => c.group === cannon?.dataset.group),
				length: chips.length,
				fire: chosen?.chips[0].id,
				free:
					document.querySelector(".bb-load")?.dataset.batchSize === "0" &&
					document.querySelector(".bb-field")?.dataset.matching === "0",
			};
		});
		if (choice.free && choice.fire) {
			await page
				.locator('.bb-chip-hit[data-id="' + choice.fire + '"]')
				.click({ force: true });
			active++;
		}
		if (choice.shot && choice.length < 14) {
			await testId(page, "cannon").click({ force: true });
			const gaps = testId(page, "gap");
			if (await gaps.count())
				await gaps
					.nth(choice.slot < 0 ? 0 : choice.slot)
					.click({ force: true });
		}
		await page.clock.runFor(350);
	}
	const r = testId(page, "result");
	await r.waitFor({ timeout: 3000 });
	assert.equal(
		await r.getAttribute("data-success"),
		"true",
		"level " + level + " " + (await r.innerText()),
	);
	await capture(page, "win-level-" + level + "-390x844");
	assert(active > 0);
	const storage = await page.evaluate(() =>
		JSON.parse(localStorage.getItem("dsa.batch-blast.2")),
	);
	assert(storage.bests.some((b) => b.level === level && b.medal !== "none"));
	const review = page.getByRole("button", { name: "Посмотреть запись" });
	await review.click({ force: true });
	const audit = page.locator(".bb-record");
	await audit.waitFor();
	await audit.getByRole("slider").fill("0");
	assert.equal(await audit.locator(".bb-field").getAttribute("data-tick"), "0");
	await page
		.getByRole("button", { name: "Закрыть запись" })
		.click({ force: true });
	if (level < 3) {
		await testId(page, "next").click({ force: true });
		await testId(page, "field").waitFor();
		assert.match(page.url(), new RegExp("level=" + (level + 1)));
	}
	checks.push({ win: level, manualDispatchRequests: active });
	await page.close();
}
async function lose(level) {
	const p = await open(level, 430, 932);
	await testId(p, "chip").first().click();
	let lost = false;
	let overflow = false;
	for (let i = 0; i < 130; i++) {
		await p.clock.runFor(1000);
		if (await testId(p, "result").count()) break;
		if (
			level === 3 &&
			!overflow &&
			Number(await testId(p, "field").getAttribute("data-overflow"))
		) {
			overflow = true;
			await capture(p, "overflow-430x932");
		}
		if (
			!lost &&
			Number(await testId(p, "field").getAttribute("data-lost")) > 0
		) {
			lost = true;
			if (level === 2) await capture(p, "deadline-430x932");
		}
	}
	assert(lost);
	if (level === 2) {
		await p.close();
		return;
	}
	const r = testId(p, "result");
	assert.equal(await r.getAttribute("data-success"), "false");
	assert(overflow);
	assert.match(await r.innerText(), /при переполнении — [1-9]/);
	await capture(p, "result-loss-430x932");
	await testId(p, "retry").click({ force: true });
	assert.equal(await testId(p, "field").getAttribute("data-lost"), "0");
	await p.close();
}
try {
	const hub = await browser.newPage({ viewport: { width: 390, height: 844 } });
	await skipGameIntros(hub);
	await hub.goto(base);
	await hub.getByTestId("batch-start-1").click();
	await testId(hub, "field").waitFor();
	assert.match(hub.url(), /game=batch-blast/);
	await hub.getByRole("button", { name: "В игровой зал", exact: true }).click();
	await hub.getByTestId("batch-start-1").waitFor();
	await hub.close();
	await mobileTutorial();
	for (const [w, h] of [
		[390, 844],
		[430, 932],
		[1280, 720],
		[1440, 900],
	]) {
		const p = await open(1, w, h);
		await geometry(p);
		await capture(p, "start-" + w + "x" + h);
		await p.keyboard.press("s");
		await geometry(p);
		await p.keyboard.press("ArrowLeft");
		await p.keyboard.press("f");
		await p.clock.runFor(220);
		assert.equal(await testId(p, "chip").count(), 7);
		assert.equal(await testId(p, "field").getAttribute("data-matching"), "1");
		await p.close();
	}
	await lose(2);
	await lose(3);
	for (const l of [1, 2, 3]) await win(l);
	assert.deepEqual(errors, []);
	assert.deepEqual(external, []);
	await writeFile(
		output + "checks.json",
		JSON.stringify(
			{ chromium: browser.version(), checks, errors, external },
			null,
			2,
		),
	);
	console.log(
		"Batch Blast: tap, drag, cancel, ammo swap, automatic cascade, keyboard, pause, help, deadlines, retry, medals, 3 wins and 5 viewports passed.",
	);
} finally {
	await browser.close();
}
