import { describe, expect, it } from "vitest";
import {
	initExactlyOnce,
	decide,
	nextDelivery,
	getResult,
	type Decision,
	type Level,
} from "./exactlyOnce";

describe("Ручное решение по каждому платежу", () => {
	for (const level of [1, 2, 3, 4, 5, 6] as const) {
		for (const seed of [1, 1207, 4294967295]) {
			it(`раунд ${level}, seed ${seed}: все оплаты начисляются ровно один раз`, () => {
				let s = initExactlyOnce(seed, level);
				const seen = new Set<string>();
				for (const event of s.events) {
					expect(nextDelivery(s)).toBe(s);
					s = decide(s, seen.has(event.id) ? "skip" : "credit");
					seen.add(event.id);
					expect(s.feedback).toBe(true);
					expect(decide(s, "credit")).toBe(s);
					s = nextDelivery(s);
				}
				expect(s.decisions).toHaveLength(s.events.length);
				expect(getResult(s)).toMatchObject({
					success: true,
					score: 1000,
					extra: 0,
					missing: 0,
				});
				expect(decide(s, "credit")).toBe(s);
			});
		}
	}
	it("первая пара с одной суммой различается по ID, третья доставка возвращает первый ID", () => {
		const [a, b, c] = initExactlyOnce(1, 1).events;
		expect(b.amount).toBe(a.amount);
		expect(a.id).not.toBe(b.id);
		expect(c.id).toBe(a.id);
		expect(c.number).not.toBe(a.number);
	});
	it("после ошибочного пропуска первый повтор всё ещё может провести платёж", () => {
		let s = initExactlyOnce(42, 1);
		for (const action of ["skip", "credit", "credit"] as Decision[])
			s = nextDelivery(decide(s, action));
		expect(s.decisions.map((d) => d.correct)).toEqual([false, true, true]);
		expect(s.decisions.at(-1)?.balance).toBe(200);
	});
	it("все начисления и все пропуски проигрывают на каждом раунде", () => {
		for (const level of [1, 2, 3] as Level[])
			for (const action of ["credit", "skip"] as const) {
				let s = initExactlyOnce(1207, level);
				while (!s.finished) s = nextDelivery(decide(s, action));
				const result = getResult(s);
				expect(result.success).toBe(false);
				expect(
					action === "credit" ? result.extra : result.missing,
				).toBeGreaterThan(0);
			}
	});
	it("нагрузка растёт: больше отдельных ID и промежуточных доставок между повторами", () => {
		const load = ([1, 2, 3, 4, 5, 6] as const).map((level) => {
			const events = initExactlyOnce(41, level).events;
			const ids = new Map<string, number>();
			let longest = 0;
			for (const [i, e] of events.entries()) {
				const last = ids.get(e.id);
				if (last !== undefined) longest = Math.max(longest, i - last - 1);
				ids.set(e.id, i);
			}
			return { count: ids.size, longest };
		});
		expect(load.map((l) => l.count)).toEqual([4, 7, 12, 14, 16, 18]);
		expect(load[0].longest).toBeLessThan(load[1].longest);
		expect(load[1].longest).toBeLessThan(load[2].longest);
	});
});
