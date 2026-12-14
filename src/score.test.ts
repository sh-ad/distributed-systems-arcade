import { expect, test } from "vitest";
import { beginAttempt, bestScore, checkCode, clearScores, finishAttempt } from "./score";

test("финиш фиксируется один раз, следующая попытка сохраняет максимум", () => {
	clearScores();
	beginAttempt("index-factory", 1000);
	expect(finishAttempt("index-factory", 80, 3000)).toEqual({ start: 1, end: 3, points: 80, id: expect.any(String) });
	expect(finishAttempt("index-factory", 42, 8000)?.end).toBe(3);
	beginAttempt("index-factory", 9000);
	expect(finishAttempt("index-factory", 0, 10000)?.points).toBe(0);
	expect(bestScore("index-factory")).toBe(80);
});
test("шесть символов зависят от игры, запуска, длительности и очков", async () => {
	const player = { first: "Ирина", last: "Ли" };
	const code = await checkCode("index-factory", 10, 20, 30, player);
	expect(code).toMatch(/^[0-9A-V]{6}$/);
	expect(await checkCode("index-factory", 10, 20, 30, player)).toBe(code);
	for (const alternative of [
        checkCode("index-factory", 10, 20, 30, {...player, last: "Ким"}),
		checkCode("batch-blast", 10, 20, 30, player), checkCode("index-factory", 11, 20, 30, player),
		checkCode("index-factory", 10, 21, 30, player), checkCode("index-factory", 10, 20, 31, player)
	]) expect(await alternative).not.toBe(code);
});
