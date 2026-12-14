import { describe, expect, it } from "vitest";
import { BASELINE_POLICIES, runBaseline } from "../batch/baseline";
import { createBatchLevelConfig, balancedStreams, batchLevels } from "../batch/levelConfig";

const levels = [1, 2, 3] as const;
const configs = levels.map((level) => createBatchLevelConfig(level, 1207));

describe("Batch Blast scenario balance", () => {
	it("все зачётные потоки достижимы на золото", () => {
		for (const level of batchLevels) {
			for (let seed=0; seed<balancedStreams[level].length; seed++) {
				expect(runBaseline(level, seed, "mixed").medal).toBe("gold");
			}
		}
	});
	it("даёт пройти три поздние смены со сжатыми сроками", () => {
		for (const level of [4, 5, 6] as const) {
			const mixed = runBaseline(level, 1207, "mixed");
			expect(mixed.onTimeRate).toBeGreaterThanOrEqual(0.8);
		}
	});
	it("даёт воспроизводимые посылки с независимыми ключами и дедлайнами", () => {
		for (const config of configs) {
			expect(createBatchLevelConfig(config.level, 1207)).toEqual(config);
			expect(
				config.arrivals.every((op) => op.deadlineTick > op.arrivedTick),
			).toBe(true);
			expect(new Set(config.arrivals.map((op) => op.key)).size).toBe(
				config.arrivals.length,
			);
		}
	});

	it("даёт игроку возможность первым выстрелом запустить две волны", () => {
		const opening = configs[0].arrivals.filter((op) => op.arrivedTick === 0);
		const belt = opening.filter(op => op.source === "belt").map(op => op.group);
		const shot = opening.find(op => op.source === "cannon")!.group;
		expect(belt.some((g,i) => g === shot && belt[i+1] === shot)).toBe(true);
	});

	it("вводит второй и третий уровни с тремя цветами и срочными посылками", () => {
		const colors = configs.map(
			({ arrivals }) => new Set(arrivals.map((op) => op.group)).size,
		);
		expect(colors).toEqual([2, 3, 3]);
		const deadlines = configs.map(({ arrivals }) =>
			[...new Set(arrivals.map((op) => op.deadlineTick - op.arrivedTick))].sort(
				(a, b) => a - b,
			),
		);
		expect(deadlines).toEqual([[260], [85, 215], [85, 185]]);
		expect(configs.map((c) => c.arrivals.length)).toEqual([32, 43, 52]);
	});

	it("плавно ускоряет чередующуюся подачу в пушку и на ленту", () => {
		for (const config of configs) {
			const incoming = config.arrivals.filter((op) => op.arrivedTick > 0);
			expect(incoming[0].arrivedTick).toBe(15);
			expect(
				incoming.every((op, i) => op.source === (i % 2 ? "cannon" : "belt")),
			).toBe(true);
			const gaps = incoming
				.slice(1)
				.map((op, i) => op.arrivedTick - incoming[i].arrivedTick);
			expect(gaps.at(-1)).toBeLessThan(gaps[0]);
			expect(
				gaps.every(
					(gap, i) =>
						gap > 0 &&
						(i === 0 || (gaps[i - 1] - gap <= 1 && gaps[i - 1] >= gap)),
				),
			).toBe(true);
		}
		expect(configs.map((c) => c.headStepTicks)).toEqual([38, 31, 25]);
	});

	it("сохраняет общие ограничения ленты, пушки и обработчика", () => {
		for (const config of configs) {
			expect(config.maxBatchSize).toBe(6);
			expect(config.ingressCapacity).toBe(3);
			expect(config.chainCapacity).toBe(14);
			expect(config.workerRate).toBe(5);
		}
	});

	it("учитывает каждую посылку и даёт выбор между временем ответа и стоимостью", () => {
		for (const level of levels) {
			const runs = new Map(
				BASELINE_POLICIES.map((policy) => [
					policy,
					runBaseline(level, 1207, policy),
				]),
			);
			for (const result of runs.values()) {
				expect(result.timelySuccess + result.failed).toBe(result.totalArrivals);
				expect(result.failed).toBeGreaterThanOrEqual(
					result.overflow + result.escaped,
				);
				expect(result.baseline - result.workUnits).toBe(result.savedWorkUnits);
			}
			const urgent = runs.get("earliest-deadline")!;
			const mixed = runs.get("mixed")!;
			expect(mixed.medal).toBe("gold");
			expect(urgent.onTimeRate).toBeGreaterThanOrEqual(0.8);
			expect(urgent.p95Latency).toBeLessThan(mixed.p95Latency!);
			expect(mixed.workUnits).toBeLessThan(urgent.workUnits);
		}
	});
});
