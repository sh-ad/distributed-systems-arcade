import { describe, expect, it } from "vitest";
import routes from "../../tests/fixtures/release-routes.json";
import {
	campaign,
	choices,
	goals,
	initial,
	isReleaseLevel,
	play,
	releaseScenario,
	releaseLevels,
	releaseServers,
	releaseSignals,
	replay,
	type Level,
} from "./releaseManager";

describe("Кампания Release Manager", () => {
	it("содержит десять уровней с действующими дедлайнами с четвёртого", () => {
		expect(releaseLevels).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
		expect(releaseLevels.map((l) => campaign[l].timeLimitSeconds)).toEqual([
			null,
			null,
			null,
			180,
			150,
			120,
			95,
			75,
			60,
			45,
		]);
		for (const value of [NaN, 0, 4.5, 11, Infinity])
			expect(isReleaseLevel(value)).toBe(false);
		expect(releaseLevels.every(isReleaseLevel)).toBe(true);
	});
	for (const level of releaseLevels) {
		for (const seed of [0, 41, 1207, 4294967295]) {
			it("проходит уровень " + level + " на seed " + seed + " за норму", () => {
				const path = routes[level];
				let s = initial(level, seed);
				for (const action of path) {
					expect(s.status).toBe("playing");
					expect(choices(s)).toContain(action);
					s = play(s, action);
				}
				expect(s.incident).toBeUndefined();
				expect(s.status).toBe("won");
				expect(goals(s).every(([, ok]) => ok)).toBe(true);
				expect(s.log).toEqual(path);
				expect(s.turn).toBe(campaign[level].parTurns);
				expect(s).toEqual(replay(level, seed, path));
				expect(choices(s)).toEqual([]);
				expect(releaseServers(s)).toContain(s.exchanges[0].backend);
				if (level >= 4)
					expect(releaseSignals(s).length).toBeGreaterThanOrEqual(2);
			});
		}
	}
	it("разные исходные состояния можно принять за норму, чужой журнал не завершает релиз", () => {
		for (const level of releaseLevels) for (const seed of [100,101,132,133]) {
			const s = releaseScenario(level,seed);
			const handoff = s.handoff!;
			const offset = handoff.cursor + Number(handoff.committed);
			const path = ["offset-" + offset, ...routes[level].slice(handoff.offset)];
			expect(replay(level,seed,path,true)).toMatchObject({status:"won",turn:campaign[level].parTurns});
			expect(replay(level,seed+2,path,true).status).not.toBe("won");
			expect(play(s,"offset-" + (handoff.cursor + Number(!handoff.committed))).incident?.field).toBe("offset");
		}
	});
	const faults: [Level, string[], string][] = [
		[4, ["write-minor", "copy-balances"], "minor"],
		[5, ["retire-v1"], "rub"],
		[6, ["retire-ledger"], "rub"],
		[7, ["shadow-run", "canary"], "minor"],
		[8, ["snapshot", "mirror-writes", "copy-stale"], "minor"],
		[9, ["roll-A", "roll-B", "produce-v2", "rewind-A"], "rub"],
		[10, ["audit-ledgers"], "minor"],
	];
	for (const [level, path, field] of faults) {
		it("показывает конкретный остановленный пакет на уровне " + level, () => {
			const s = replay(level, 13, path);
			expect(s.status).toBe("incident");
			expect(s.incident?.field).toBe(field);
			expect(s.incident?.wire.id).toBeTruthy();
			expect(s.exchanges.find((x) => x.issue)?.issue).toEqual(s.incident);
			expect(choices(s)).toEqual([]);
			expect(play(s, "wait")).toBe(s);
			const before = replay(level, 13, path.slice(0, -1));
			expect(before.status).toBe("playing");
			expect(play(before, path.at(-1)!)).toEqual(s);
		});
	}
	it("очередь сохраняет остановленный пакет и хвост", () => {
		const base = initial(5, 31);
		const startIds = base.migration!.queue.map((p) => p.wire.id);
		const stopped = play(base, "retire-v1");
		expect(stopped.migration!.queue.slice(0, -1).map((p) => p.wire.id)).toEqual(
			startIds,
		);
		const migrated = replay(5, 31, routes[5]);
		expect(migrated.migration!.queue).toHaveLength(0);
		expect(migrated.accepted).toBe(startIds.length + migrated.turn);
	});
	it("различает новый пакет у старого читателя и старый пакет у нового читателя", () => {
		for (const level of [5, 10] as const) {
			const olderReader = replay(level, 7, [
				"produce-v2",
				...Array(6).fill("wait"),
			]);
			expect(olderReader.incident).toMatchObject({
				kind: "forward",
				side: "request",
				field: "minor",
			});
			const retiredReader = replay(level, 7, ["retire-v1"]);
			expect(retiredReader.incident).toMatchObject({
				kind: "backward",
				side: "request",
				field: "rub",
			});
		}
		const oldNode = replay(9, 7, ["produce-v2"]);
		expect(oldNode.incident).toMatchObject({ kind: "forward", field: "rub" });
	});
	it("теневая ошибка видна до передачи её покупателю", () => {
		const shadow = replay(7, 33, ["shadow-run"]);
		expect(shadow.status).toBe("playing");
		expect(shadow.migration!.shadowErrors).toBe(3);
		expect(
			shadow.exchanges.every(
				(x) =>
					x.row?.actualMinor === x.response?.minor &&
					x.row?.shadowMinor !== x.response?.minor,
			),
		).toBe(true);
		const canary = play(shadow, "canary");
		expect(canary.exchanges.filter((x) => x.issue)).toHaveLength(1);
		expect(canary.exchanges.find((x) => x.issue)?.backend).toBe("B");
	});
	it("при переносе снимка проверяет ревизию и сохраняет конкурирующее изменение", () => {
		const before = replay(8, 12, ["mirror-writes", "snapshot"]);
		expect(
			before.migration!.accounts.some(
				(a, i) => a.revision !== before.migration!.snapshot[i].revision,
			),
		).toBe(true);
		const migrated = play(before, "copy-cas");
		expect(migrated.migration!.skippedStale).toBeGreaterThan(0);
		expect(
			migrated.migration!.accounts.every((a) => a.minor === a.expectedMinor),
		).toBe(true);
		expect(play(before, "copy-stale").status).toBe("incident");
	});
	it("внешний адаптер действительно переводит wire v2 в v1 у откатившегося узла", () => {
		const s = replay(9, 12, routes[9].slice(0, -1));
		const a = s.exchanges.find((x) => x.backend === "A")!;
		expect(a.serverVersion).toBe(1);
		expect(a.request.minor).toBe(Number(a.row!.rub) * 100);
		expect(a.response!.acceptedMinor).toBe(a.request.minor);
		expect(s.rollbackTested).toBe(true);
	});
	it("учитывает такты ожидания и проверяет победу на последнем такте", () => {
		for (const level of releaseLevels.slice(3)) {
			expect(
				replay(level, 1, Array(campaign[level].limit).fill("wait")).status,
			).toBe("budget");
			const path = routes[level];
			const tail = path.at(-1)!;
			const s = replay(level, 1, [
				...path.slice(0, -1),
				...Array(campaign[level].limit - path.length).fill("wait"),
				tail,
			]);
			expect(s.status, s.incident?.reason).toBe("won");
			expect(s.turn).toBe(campaign[level].limit);
		}
	});
});
