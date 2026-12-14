import { afterEach, expect, it, vi } from "vitest";
import { decide, initExactlyOnce, nextDelivery } from "./sim/exactlyOnce";
import {
	emptyProfile,
	readProfile,
	rebuild,
	storeProfile,
	tapeOf,
} from "./profile";

afterEach(() => vi.unstubAllGlobals());
function storage() {
	const data = new Map<string, string>();
	vi.stubGlobal("localStorage", {
		getItem: (k: string) => data.get(k) ?? null,
		setItem: (k: string, v: string) => data.set(k, v),
	});
	return data;
}
it("восстанавливает решение, баланс и видимую обратную связь после перезагрузки", () => {
	storage();
	let s = decide(initExactlyOnce(1207, 1), "credit");
	const profile = { ...emptyProfile(), last: tapeOf(s, "испытание") };
	storeProfile(profile);
	expect(rebuild(readProfile().last!)).toEqual(s);
	s = nextDelivery(s);
	expect(rebuild(tapeOf(s))).toEqual(s);
});
it("сохраняет финальную квитанцию и завершённый раунд как разные состояния", () => {
	let s = initExactlyOnce(17, 1);
	for (let i = 0; i < s.events.length; i++) {
		s = decide(s, "credit");
		if (i < s.events.length - 1) s = nextDelivery(s);
	}
	expect(rebuild(tapeOf(s)).feedback).toBe(true);
	expect(rebuild(tapeOf(nextDelivery(s))).finished).toBe(true);
});
it("сохраняет корректные рекорды при повреждённой попытке и открывает пустой профиль при испорченном JSON", () => {
	const data = storage();
	const award = {
		level: 1 as const,
		seed: 12,
		mode: "практика" as const,
		score: 1000,
		medal: "gold",
		incident: "P-93",
	};
	const p = { ...emptyProfile(), awards: { a: award } };
	storeProfile(p);
	const key = [...data.keys()][0];
	data.set(
		key,
		JSON.stringify({
			...p,
			last: { ...tapeOf(initExactlyOnce(2, 1)), actions: ["startAuto"] },
		}),
	);
	expect(readProfile()).toEqual(p);
	data.set(key, "{");
	expect(readProfile()).toEqual(emptyProfile());
});
it("хранит текущую игру в памяти при отключённом localStorage", () => {
	vi.stubGlobal("localStorage", undefined);
	const p = {
		...emptyProfile(),
		last: tapeOf(decide(initExactlyOnce(9, 2), "credit")),
	};
	storeProfile(p);
	expect(readProfile()).toEqual(p);
});
