import { describe, expect, it } from "vitest";
import {
	forecast,
	missions,
	modules,
	pads,
	type Kind,
	type Level,
} from "../retry/campaign";
import {
	applyRetryStormAction as act,
	createRetryStormState as init,
	replayRetryStorm,
	stepRetryStorm as step,
	won,
	type RetryStormState,
} from "./retryStorm";

type Build = [number, Kind][];
function fight(
	level: Level,
	seed: number,
	build: Build,
	pulses = true,
): RetryStormState {
	let s = init(seed, level);
	for (let wave = 0; wave < missions[level].waves; wave++) {
		for (const [slot, kind] of build) s = act(s, { type: "build", slot, kind });
		if (wave > 0 && build.length)
			s = act(s, { type: "build", slot: 5, kind: "worker" });
		s = act(s, { type: "startWave" });
		while (s.phase === "running") {
			if (pulses && s.towers.some((t) => t && t.heat >= 83))
				s = act(s, { type: "vent" });
			s = step(s);
		}
		if (s.phase === "results") return s;
		s = act(s, { type: "nextWave" });
	}
	return s;
}

describe("Retry Storm / оборона шлюза", () => {
	it("позволяет защитить шлюз в трёх поздних миссиях", () => {
		for (const level of [4, 5, 6] as const) {
			const result = fight(level, 1207, [[0,"dedup"],[1,"batch"],[3,"cooler"],[4,"worker"],[5,"worker"]]);
			expect(won(result), "Миссия " + level).toBe(true);
		}
	});
	it("открывает восемь модулей за три миссии; оплачивает только доступные площадки", () => {
		expect(Object.keys(modules)).toHaveLength(8);
		let s = init(1, 1);
		expect(act(s, { type: "build", slot: 0, kind: "priority" })).toBe(s);
		expect(act(s, { type: "sell", slot: 2 })).toBe(s);
		s = act(s, { type: "build", slot: 0, kind: "dedup" });
		expect(s.credits).toBe(5);
		expect(act(s, { type: "build", slot: 0, kind: "worker" })).toBe(s);
		const returned = act(s, { type: "sell", slot: 0 });
		expect(returned.credits).toBe(8);
		const live = act(s, { type: "startWave" });
		expect(act(live, { type: "sell", slot: 0 })).toBe(live);
		const placed = act(live, { type: "build", slot: 1, kind: "worker" });
		expect(placed.credits).toBe(1);
		expect(act(placed, { type: "build", slot: 4, kind: "worker" })).toBe(
			placed,
		);
	});
	it("плотность и номера в прогнозе не меняются от схемы защиты", () => {
		expect(forecast(3, 1, 17)).toEqual(forecast(3, 1, 17));
		expect(forecast(3, 1, 17)).not.toEqual(forecast(3, 1, 18));
		expect(init(17, 3).arrivals).toEqual(forecast(3, 0, 17));
	});
	it("распространяет перегрев в новые попытки реальных ожидающих клиентов", () => {
		const loss = fight(3, 1207, [], false);
		expect(loss.shield).toBe(0);
		expect(loss.metrics.overheats).toBeGreaterThan(0);
		expect(loss.metrics.heatRetries).toBeGreaterThan(0);
		expect(loss.metrics.retries).toBeGreaterThanOrEqual(
			loss.metrics.heatRetries,
		);
		expect(Object.values(loss.requests).every((r) => r.attempts <= 4)).toBe(
			true,
		);
		expect(won(loss)).toBe(false);
	});
	it("схлопывает только соседние дубли; один оригинал приносит один ответ", () => {
		const result = fight(1, 1207, [
			[0, "dedup"],
			[3, "worker"],
		]);
		expect(result.metrics.merged).toBeGreaterThan(0);
		expect(result.metrics.answered).toBe(result.metrics.originals);
		expect(won(result)).toBe(true);
		expect(result.towers[0]!.handled).toBe(result.metrics.merged);
	});
	it("радиатор, дальняя башня и ускоритель меняют работу соседей в пределах радиуса", () => {
		const result = fight(3, 1207, [
			[0, "dedup"],
			[1, "priority"],
			[3, "cooler"],
			[4, "relay"],
		]);
		expect(result.towers[1]!.handled).toBeGreaterThan(0);
		expect(result.towers[3]!.handled).toBeGreaterThan(0);
		expect(result.towers[4]!.handled).toBeGreaterThan(0);
		expect(won(result)).toBe(true);
	});
	it("сохраняет две выигрышных схемы финальной обороны", () => {
		const direct = fight(3, 1207, [
			[0, "worker"],
			[1, "cooler"],
			[3, "worker"],
		]);
		const filtered = fight(3, 1207, [
			[0, "backoff"],
			[1, "batch"],
			[3, "cooler"],
			[4, "cache"],
		]);
		expect(won(direct)).toBe(true);
		expect(won(filtered)).toBe(true);
		expect(filtered.metrics.deferred).toBeGreaterThan(0);
		expect(filtered.metrics.cached).toBeGreaterThan(0);
		expect(filtered.towers[1]!.handled).toBeGreaterThan(0);
	});
	for (const [level, build] of [
		[
			1,
			[
				[0, "dedup"],
				[3, "worker"],
			],
		],
		[
			2,
			[
				[1, "batch"],
				[3, "cooler"],
				[4, "worker"],
			],
		],
		[
			3,
			[
				[0, "worker"],
				[1, "cooler"],
				[3, "worker"],
			],
		],
	] as [Level, Build][]) {
		for (const seed of [1, 17, 1207])
			it(
				"воспроизводит расстановку и импульсы: " + level + " / " + seed,
				() => {
					const s = fight(level, seed, build);
					expect(won(s)).toBe(true);
					expect(replayRetryStorm(seed, level, s.actionLog, s.tick)).toEqual(s);
					expect(replayRetryStorm(seed, level, s.actionLog, 1).tick).toBe(1);
					expect(s.metrics.answered).toBeLessThanOrEqual(s.metrics.originals);
				},
			);
	}
	it("расходует импульс и блокирует повторный ввод до перезарядки", () => {
		const initial = init(5, 2);
		const live = act(initial, { type: "startWave" });
		const burst = act(live, { type: "overclock" });
		expect(burst.boostUntil - burst.tick).toBe(28);
		expect(burst.charges).toBe(2);
		expect(act(burst, { type: "vent" })).toBe(burst);
		let s = burst;
		for (let n = 0; n < 12; n++) s = step(s);
		const cold = act(s, { type: "vent" });
		expect(cold.charges).toBe(1);
		expect(cold.towers.filter(Boolean).length).toBeLessThan(pads.length);
		expect(initial.tick).toBe(0);
	});
});
