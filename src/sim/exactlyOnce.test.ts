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
	it("один seed воспроизводит очередь, разные дают разные правильные решения", () => {
		for (const level of [1,2,3,4,5,6] as const) {
			const patterns = new Set<string>();
			for (let i=0; i<32; i++) {
				const seed = Math.imul(i+1, 2654435761) >>> 0;
				const {events} = initExactlyOnce(seed, level);
				expect(initExactlyOnce(seed,level).events).toEqual(events);
				const seen = new Set<string>();
				patterns.add(events.map(e => {const repeated = seen.has(e.id); seen.add(e.id); return Number(repeated);}).join(""));
			}
			expect(patterns.size).toBeGreaterThan(8);
		}
	});
	it("пропущенный первый платёж можно начислить по его повтору", () => {
		let s = initExactlyOnce(42,1);
		const first = s.events[0];
		for (const event of s.events) {
			const action = event.number > 1 && event.id === first.id ? "credit" : "skip";
			s = nextDelivery(decide(s, action));
			if (action === "credit") break;
		}
		expect(s.decisions.at(-1)).toMatchObject({correct:true,balance:first.amount});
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
