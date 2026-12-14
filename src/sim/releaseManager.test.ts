import { describe, it, expect } from "vitest";
import { campaign, play, replay, choices } from "./releaseManager";
const routes = [
	["email-add", "publish", "wait", "wait", "email-required"],
	[
		"names-add",
		"names-adapter",
		"publish",
		"wait",
		"names-drop",
		"locale-default",
		"locale-required",
	],
	[
		"bridge-A",
		"bridge-B",
		"parcel-type",
		"publish",
		"enum-expand",
		"response-adapter",
		"final-A",
		"final-B",
		"flag-on",
		"rollback-A",
		"final-A",
	],
];
describe("Контракты в живом потоке", () => {
	for (const level of [1, 2, 3] as const)
		for (const seed of [41, 1207])
			it("проходит релиз " + level + " на потоке " + seed, () => {
				const s = replay(level, seed, routes[level - 1]);
				expect(s.status, s.incident?.reason).toBe("won");
				expect(s.incident).toBeUndefined();
				expect(s.turn).toBe(routes[level - 1].length);
				expect(s.rows.length).toBe(s.accepted);
				expect(s.exchanges.every((x) => x.response)).toBe(true);
			});
	it("обязательный email ломает старое сообщение, отмена воспроизводит исходный такт", () => {
		const before = replay(1, 7, ["email-add"]);
		const s = play(before, "email-required");
		expect(s.incident).toMatchObject({
			side: "request",
			kind: "backward",
			field: "email",
		});
		expect(s.incident?.wire.email).toBeUndefined();
		expect(replay(1, 7, s.log.slice(0, -1))).toEqual(before);
	});
	it("обновляет только одного пользователя за ход", () => {
		const s = replay(1, 1, ["email-add", "publish"]);
		expect(new Set(s.users.map((u) => u.version)).size).toBe(2);
	});
	it("сохраняет конкретный email из сообщения и отклоняет подмену имени", () => {
		const s = replay(1, 1, routes[0]);
		expect(
			s.exchanges.every(
				(x) =>
					x.request.email === s.rows.find((r) => r.id === x.request.id)?.email,
			),
		).toBe(true);
		const loss = replay(2, 1, [
			"names-add",
			"names-default",
			"publish",
			"wait",
			"names-drop",
		]);
		expect(loss.incident?.kind).toBe("data");
	});
	it("клиент старой версии получает новое enum в ответе", () => {
		const s = replay(3, 1, [
			"bridge-A",
			"bridge-B",
			"parcel-type",
			"publish",
			"enum-expand",
			"final-A",
			"flag-on",
		]);
		expect(s.incident).toMatchObject({
			kind: "forward",
			side: "response",
			field: "state",
			wire: { state: "pickup" },
		});
	});
	it("откат возвращает предыдущую сборку и прогоняет трафик", () => {
		const s = replay(3, 1, routes[2].slice(0, -1));
		expect(s.backends.A.version).toBe(2);
		expect(
			s.exchanges.some((x) => x.backend === "A" && x.serverVersion === 2),
		).toBe(true);
		expect(s.rollbackTested).toBe(true);
	});
	it("учитывает ожидание в бюджете и допускает победу на последнем ходу", () => {
		const n = campaign[1].limit;
		const s = replay(1, 7, Array(n).fill("wait"));
		expect(s.status).toBe("budget");
		expect(choices(s)).toEqual([]);
		expect(
			replay(1, 7, [...Array(n - routes[0].length).fill("wait"), ...routes[0]])
				.status,
		).toBe("won");
	});
});
