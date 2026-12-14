import assert from "node:assert/strict";
import { chromium } from "playwright";
import { skipGameIntros } from "./game-intros.mjs";
const base = new URL(
	process.env.ARCADE_URL ?? "../dist/arcade.html",
	import.meta.url,
);
base[base.protocol === "file:" ? "hash" : "search"] =
	"game=exactly-once&level=1&seed=2969029776";
const browser = await chromium.launch();
try {
	for (const width of [390, 1280]) {
		const page = await browser.newPage({
			viewport: { width, height: width === 390 ? 844 : 720 },
		});
		await skipGameIntros(page);
		await page.clock.install();
		await page.goto(base.href);
		const id = (k) => page.getByTestId(k);
		const guide = id("first-round-guide");
		await guide.waitFor();
		assert.equal(await guide.getAttribute("data-step"), "1");
		const first = await id("payment-id").innerText();
		assert.match(await guide.innerText(), new RegExp(first));
		const actionRect = await id("credit").boundingBox();
		assert.ok(actionRect.y + actionRect.height <= page.viewportSize().height);
		await page.clock.runFor(800);
		assert.equal(await id("payment-id").innerText(), first);
		await page.keyboard.press("1");
		assert.match(await id("decision-feedback").innerText(), /100 ₽/);
		const nextRect = await id("next-delivery").boundingBox();
		assert.equal(nextRect.y, actionRect.y);
		assert.ok((await id("decision-feedback").boundingBox()).y >= nextRect.y + nextRect.height);
		await id("next-delivery").click();
		assert.equal(await guide.getAttribute("data-step"), "2");
		const second = await id("payment-id").innerText();
		assert.notEqual(second, first);
		assert.equal(await id("payment-amount").innerText(), "100 ₽");
		await page.keyboard.press("1");
		await id("next-delivery").click();
		assert.equal(await guide.getAttribute("data-step"), "3");
		assert.equal(await id("payment-id").innerText(), first);
		await page.keyboard.press("2");
		assert.equal(await id("balance").innerText(), "200 ₽");
		await id("next-delivery").click();
		assert.equal(await guide.count(), 0);
		await page.reload();
		await id("field").waitFor();
		assert.equal(await id("accuracy").innerText(), "3 из 3");
		assert.equal(await guide.count(), 0);
		await page.clock.runFor(5000);
		assert.match(await id("decision-feedback").innerText(), /Время вышло/);
		await page.clock.runFor(12000);
		assert.equal(await id("accuracy").innerText(), "3 из 4");
		await page.close();
	}
	const page = await browser.newPage();
	await skipGameIntros(page);
	await page.goto(base.href);
	const skipRect = await page.getByTestId("skip").boundingBox();
	await page.getByTestId("skip").click();
	const nextRect = await page.getByTestId("next-delivery").boundingBox();
	assert.equal(nextRect.y, skipRect.y);
	assert.ok(nextRect.x <= skipRect.x && nextRect.x + nextRect.width >= skipRect.x + skipRect.width);
	await page.getByTestId("next-delivery").click();
	await page.getByTestId("credit").click();
	await page.getByTestId("next-delivery").click();
	assert.match(
		await page.getByTestId("first-round-guide").innerText(),
		/ещё можно начислить/,
	);
	await page.getByRole("button", { name: "Пропустить обучение" }).click();
	await page.getByTestId("credit").click();
	assert.match(
		await page.getByTestId("decision-feedback").innerText(),
		/^Верно/,
	);
	await page.close();
	console.log(
		"Exactly Once: обучение по двум реальным ID, истечение времени, сохранение и восстановление пропущенного платежа.",
	);
} finally {
	await browser.close();
}
