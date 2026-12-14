import { createBatchLevelConfig } from "../batch/levelConfig";
import { describe, expect, it } from "vitest";
import {
	batchCost,
	batchDurationTicks,
	createBatchBlast,
	getBatchBlastResult,
	getDispatchPreview,
	queueBatchBlastAction,
	replayBatchBlast,
	stepBatchBlast,
	startBatchScenario,
	type BatchBlastState,
} from "./batchBlast";

function openingBatch(state: BatchBlastState) {
	const operationId = state.chain[2];
	expect(operationId).toBeDefined();
	queueBatchBlastAction(state, { type: "dispatch", operationId });
	stepBatchBlast(state);
	return state.processor?.batch;
}

describe("Batch Blast engine", () => {
	it("считает фиксированную стоимость и округляет время каждого батча отдельно", () => {
		const six = Array.from({ length: 6 }, () => ({ workUnits: 1 }));

		expect(
			Array.from({ length: 6 }, () => batchCost([{ workUnits: 1 }])),
		).toEqual([5, 5, 5, 5, 5, 5]);
		expect(
			six.reduce((sum, operation) => sum + batchCost([operation]), 0),
		).toBe(30);
		expect(batchCost(six)).toBe(10);
		expect(batchDurationTicks(5, 4)).toBe(13);
		expect(batchDurationTicks(10, 4)).toBe(25);
	});

	it("засчитывает ответ, завершившийся ровно в deadline", () => {
		const state = createBatchBlast(1207, 1);
		const batch = openingBatch(state);
		expect(batch).toBeDefined();
		for (const operationId of batch!.operationIds)
			state.operations[operationId].deadlineTick = batch!.finishTick;

		stepBatchBlast(state, batch!.finishTick - state.tick);

		expect(
			batch!.operationIds.map((id) => state.operations[id].status),
		).toEqual(["success", "success"]);
	});

	it("оставляет просроченную работу активного батча у занятого обработчика", () => {
		const state = createBatchBlast(1207, 1);
		const batch = openingBatch(state);
		expect(batch).toBeDefined();
		for (const operationId of batch!.operationIds)
			state.operations[operationId].deadlineTick = batch!.finishTick - 1;

		stepBatchBlast(state, batch!.finishTick - 1 - state.tick);
		expect(state.processor?.batch.id).toBe(batch!.id);
		expect(
			batch!.operationIds.map((id) => state.operations[id].status),
		).toEqual(["failed", "failed"]);

		stepBatchBlast(state);
		expect(state.processor).toBeNull();
		expect(
			batch!.operationIds.every(
				(id) => state.operations[id].status === "failed",
			),
		).toBe(true);
	});

	it("отменяет выстрел по исчезнувшему стыку, сохраняя событие в пушке", () => {
		const state = createBatchBlast(1207, 1);
		const [leftId, rightId] = state.chain;
		const shotId = state.ingress[0];
		state.operations[rightId].deadlineTick = state.tick + 1;
		queueBatchBlastAction(state, {
			type: "shoot",
			shotId,
			leftId,
			rightId,
		});

		stepBatchBlast(state);

		expect(state.ingress[0]).toBe(shotId);
		expect(state.operations[shotId].status).toBe("ingress");
		expect(state.chain).not.toContain(shotId);
	});

	it("начинает с доступной синей пары между разомкнутыми янтарными группами", () => {
		const state = createBatchBlast(1207, 1);

		expect(state.chain.map((id) => state.operations[id].group)).toEqual(["blue", "amber", "blue", "blue", "amber", "amber"]);
		expect(state.head).toBe(5);
		expect(state.ingress.map(id => state.operations[id].group)).toEqual(["blue", "amber"]);
	});

	it("после превышения лимита выбирает шесть операций со стороны выхода", () => {
		const state = createBatchBlast(1207, 1);
		const ops = state.config.arrivals.slice(0, 8);
		const ids = ops.map((op) => op.id);
		for (const op of ops)
			state.operations[op.id] = { ...op, group: "blue", status: "chain" };
		state.ingress = [];
		state.chain = ids;
		state.head = ids.length - 1;
		expect(getDispatchPreview(state, ids[0]).ids).toEqual(ids.slice(-6));
	});

	it("впускает следующую ленточную посылку, сохраняя выбранные снаряды", () => {
		const s = createBatchBlast(1207, 1), ammo = [...s.ingress];
		const feed = s.config.arrivals.find(op => op.arrivedTick > 0 && op.source === "belt")!;
		stepBatchBlast(s, feed.arrivedTick);
		expect(s.chain[0]).toBe(feed.id);
		expect(s.ingress).toEqual(ammo);
	});

	it("попадание в синюю пару вызывает вторую волну только после схождения янтарных краёв", () => {
		const s = createBatchBlast(1207, 1);
		queueBatchBlastAction(s, { type: "shoot", shotId: s.ingress[0], leftId: s.chain[2], rightId: s.chain[3] });
		stepBatchBlast(s, 1);
		expect(s.match).toMatchObject({depth: 1});
		expect(s.batches).toHaveLength(0);
		stepBatchBlast(s, 5);
		expect(s.batches[0]).toMatchObject({depth: 1, group: "blue", costUnits: 7});
		expect(s.match).toMatchObject({depth: 2});
		stepBatchBlast(s, 34);
		expect(s.batches[1]).toMatchObject({depth: 2, group: "amber"});
		expect(s.metrics.timelySuccess).toBe(6);
		expect(s.metrics.longestCascade).toBe(2);
		expect(replayBatchBlast(s.seed, s.level, s.actionLog, s.tick)).toEqual(s);
	});

	it("разрешает запасной снаряд, но промах не создаёт батч", () => {
		const s = createBatchBlast(77, 1), [first, reserve] = s.ingress;
		queueBatchBlastAction(s, {type: "shoot", shotId: reserve, leftId: s.chain[0], rightId: s.chain[1]});
		stepBatchBlast(s);
		expect(s.chain[1]).toBe(reserve);
		expect(s.ingress[0]).toBe(first);
		expect(s.match).toBeNull();
		expect(s.batches).toHaveLength(0);
	});

	it("не превышает вместимость буферов и не клонирует операции", () => {
		const state = createBatchBlast(7731, 3);
		const ownership = new Map<string, number>();
		for (let index = 0; index < 300 && !state.finished; index += 1) {
			stepBatchBlast(state);
			expect(state.ingress.length).toBeLessThanOrEqual(3);
			expect(state.chain.length).toBeLessThanOrEqual(14);
			const active = [
				...state.ingress,
				...state.chain,
				...(state.processor?.batch.operationIds ?? []),
			];
			ownership.clear();
			for (const id of active) ownership.set(id, (ownership.get(id) ?? 0) + 1);
			expect([...ownership.values()].every((count) => count === 1)).toBe(true);
		}
		expect(state.operations).toBeDefined();
		expect(getBatchBlastResult(state).totalArrivals).toBeGreaterThan(0);
	});

	it("повторяет тот же seed и журнал действий в идентичное состояние", () => {
		const state = createBatchBlast(88, 1);
		queueBatchBlastAction(state, {
			type: "dispatch",
			operationId: state.chain[0],
		});
		stepBatchBlast(state, 12);
		const replayed = replayBatchBlast(88, 1, state.actionLog, state.tick);

		expect(replayed).toEqual(state);
	});
});

it("один выстрел и отправка за такт, ручная отправка приоритетнее выхода", () => {
	const s = createBatchBlast(1207, 1);
	const [a, b] = s.chain;
	const shot = s.ingress[0];
	s.head = 13;
	s.config.headStepTicks = 1;
	queueBatchBlastAction(s, { type: "shoot", shotId: shot, leftId: a, rightId: b });
	const tail = s.chain.at(-1)!;
	queueBatchBlastAction(s, { type: "dispatch", operationId: tail });
	queueBatchBlastAction(s, { type: "dispatch", operationId: b });
	stepBatchBlast(s);
	expect(s.batches).toHaveLength(1);
	expect(s.batches[0].operationIds).toContain(tail);
	expect(s.chain).toContain(shot);
	expect(s.metrics.escaped).toBe(0);
	stepBatchBlast(s, 3);
	expect(s.metrics.escaped).toBeGreaterThan(0);
});

it("три дедлайна: ожидание тройки теряет первый ответ, одиночка и двойка успевают все", () => {
	const config = createBatchLevelConfig(2, 7);
	config.headStepTicks = 100;
	config.workerRate = 4;
	config.arrivals = config.arrivals.slice(0, 3).map((op, i) => ({
		...op,
		id: String(i + 1),
		source: "cannon",
		group: "blue",
		arrivedTick: 10 * i,
		deadlineTick: 33 + 10 * i,
	}));
	const play = (split: boolean) => {
		const shot = (id: string, leftId: string | null) => ({
			type: "shoot" as const,
			shotId: id,
			leftId,
			rightId: null,
		});
		const send = (id: string) => ({
			type: "dispatch" as const,
			operationId: id,
		});
		const state = startBatchScenario(
			7,
			config,
			split ? [shot("1", null), send("1")] : [shot("1", null)],
		);
		stepBatchBlast(state, 9);
		queueBatchBlastAction(state, shot("2", split ? null : "1"));
		stepBatchBlast(state, 10);
		queueBatchBlastAction(state, shot("3", "2"));
		queueBatchBlastAction(state, send("3"));
		stepBatchBlast(state, 50);
		return state;
	};
	const large = play(false),
		split = play(true);
	expect(large.batches.map((b) => b.finishTick)).toEqual([43]);
	expect(getBatchBlastResult(large)).toMatchObject({
		timelySuccess: 2,
		failed: 1,
		savedWorkUnits: 8,
		workUnits: 7,
		comboScore: 2,
		score: 216,
	});
	expect(split.batches.map((b) => b.finishTick)).toEqual([13, 35]);
	expect(getBatchBlastResult(split)).toMatchObject({
		timelySuccess: 3,
		failed: 0,
		savedWorkUnits: 4,
		workUnits: 11,
		p95Latency: 25,
	});
});

it("считает только отправленные операции в экономии, переполнение терминально", () => {
	const cfg = createBatchLevelConfig(2, 1207);
	cfg.arrivals = cfg.arrivals
		.slice(0, 5)
		.reverse()
		.map((op) => ({ ...op, source: "cannon", arrivedTick: 0, deadlineTick: 100 }));
	const s = startBatchScenario(1207, cfg);
	expect(s.ingress).toEqual(["L2-OP-001", "L2-OP-002", "L2-OP-003"]);
	expect(s.metrics.overflow).toBe(2);
	const id = s.ingress[0];
	queueBatchBlastAction(s, {
		type: "shoot",
		shotId: id,
		leftId: null,
		rightId: null,
	});
	queueBatchBlastAction(s, { type: "dispatch", operationId: id });
	stepBatchBlast(s, 2);
	expect(getBatchBlastResult(s)).toMatchObject({
		totalArrivals: 5,
		failed: 2,
		baseline: 5,
		workUnits: 5,
		savedWorkUnits: 0,
	});
});

it("проверяет владение, границы поля и итоговые метрики на полных трассах", () => {
	for (const seed of [0, 1, 87, 1207, 0xffffffff]) {
		for (const level of [1, 2, 3] as const) {
			const s = createBatchBlast(seed, level);
			while (!s.finished) {
				const shotId = s.ingress[0];
				if (shotId && s.tick % 3 === 0)
					queueBatchBlastAction(s, {
						type: "shoot",
						shotId,
						leftId: s.chain.at(-1) ?? null,
						rightId: null,
					});
				if (s.chain.length && s.tick % 11 === 0)
					queueBatchBlastAction(s, {
						type: "dispatch",
						operationId: s.chain[Math.floor(s.chain.length / 2)],
					});
				stepBatchBlast(s);
				const active = [
					...s.ingress,
					...s.chain,
					...(s.processor?.batch.operationIds ?? []),
				];
				if (
					new Set(active).size !== active.length ||
					s.ingress.length > 3 ||
					s.chain.length > 14 ||
					s.head >= 14 ||
					s.head < s.chain.length - 1 ||
					(!s.chain.length && s.head !== -1)
				)
					throw new Error(
						"Нарушена геометрия или уникальность на такте " + s.tick,
					);
				for (const op of Object.values(s.operations)) {
					if (
						(op.status === "ingress" && !s.ingress.includes(op.id)) ||
						(op.status === "chain" && !s.chain.includes(op.id)) ||
						(op.status === "running" &&
							!s.processor?.batch.operationIds.includes(op.id))
					)
						throw new Error("Потеряна операция " + op.id);
				}
			}
			expect(s.metrics.timelySuccess + s.metrics.failed).toBe(
				s.config.arrivals.length,
			);
			expect(
				s.batches.every(
					(b, i) =>
						b.operationIds.length <= 6 &&
						b.operationIds.every((id) => s.operations[id].group === b.group) &&
						(!i || s.batches[i - 1].finishTick <= b.dispatchedTick),
				),
			).toBe(true);
			expect(s.metrics.workUnits).toBe(
				s.batches.reduce((sum, b) => sum + b.costUnits, 0),
			);
			expect(replayBatchBlast(seed, level, s.actionLog, s.tick)).toEqual(s);
		}
	}
});

it("завершает те же шесть запросов за 25 тактов в одном батче и за 78 тактов в шести", () => {
	const config = createBatchLevelConfig(2, 1207);
	config.workerRate = 4;
	config.headStepTicks = 100;
	config.arrivals = config.arrivals.slice(0, 6).map((op, i) => ({
		...op, id: String(i), group: "blue", source: "belt", arrivedTick: i * 13, deadlineTick:160,
	}));
	const singles = startBatchScenario(1207, config);
	while (!singles.finished) {
		if (singles.chain.length && !singles.processor)
			queueBatchBlastAction(singles, {type: "dispatch", operationId: singles.chain[0]});
		stepBatchBlast(singles);
	}
	for (const op of config.arrivals) op.arrivedTick = 0;
	const packed = startBatchScenario(1207, config);
	queueBatchBlastAction(packed, {type: "dispatch", operationId: packed.chain[0]});
	stepBatchBlast(packed, 160);
	for (const [s, count, work, ticks] of [
		[singles, 6, 30, 78],
		[packed, 1, 10, 25],
	] as const) {
		expect(s.batches).toHaveLength(count);
		expect(
			s.batches.reduce((n, b) => n + b.finishTick - b.dispatchedTick, 0),
		).toBe(ticks);
		expect(getBatchBlastResult(s)).toMatchObject({
			timelySuccess: 6,
			totalArrivals: 6,
			workUnits: work,
			failed: 0,
		});
	}
});
