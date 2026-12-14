import {
	createBatchLevelConfig,
	type BatchGroup,
	type BatchBlastLevel,
	type BatchBlastConfig,
	type OperationSpec,
} from "../batch/levelConfig";

export type Operation = OperationSpec & {
	status: "ingress" | "chain" | "running" | "success" | "failed";
	finishedTick?: number;
	failure?: "deadline" | "overflow" | "exit";
};
export type Batch = {
	id: string;
	group: BatchGroup;
	operationIds: string[];
	dispatchedTick: number;
	finishTick: number;
	costUnits: number;
	automatic: boolean;
	depth: number;
};
export type ShootAction = {
	type: "shoot";
	shotId: string;
	leftId: string | null;
	rightId: string | null;
};
export type BatchBlastAction =
	| ShootAction
	| { type: "dispatch"; operationId: string };
export type ActionRecord = BatchBlastAction & {
	tick: number;
	sequence: number;
};
export type BlastEvent = {
	type: "shot" | "dispatch" | "complete" | "failed" | "auto" | "reject";
	tick: number;
	ids: string[];
	message?: string;
};
export type BatchBlastState = {
	level: BatchBlastLevel;
	seed: number;
	tick: number;
	config: BatchBlastConfig;
	operations: Record<string, Operation>;
	nextArrival: number;
	ingress: string[];
	chain: string[];
	head: number;
	match: { ids: string[]; due: number; depth: number } | null;
	processor: { batch: Batch } | null;
	batches: Batch[];
	actionLog: ActionRecord[];
	pendingActions: ActionRecord[];
	metrics: {
		timelySuccess: number;
		failed: number;
		overflow: number;
		escaped: number;
		longestCascade: number;
		workUnits: number;
		sentOperationCount: number;
		dispatchedBatches: number;
		completedOperations: number;
		latencies: number[];
		comboOperations: number;
	};
	events: BlastEvent[];
	finished: boolean;
	started: boolean;
};

export function batchCost(
	operations: ReadonlyArray<Pick<Operation, "workUnits">>,
	overhead = 4,
) {
	return overhead + operations.reduce((sum, op) => sum + op.workUnits, 0);
}
export function batchDurationTicks(cost: number, rate = 4) {
	return Math.ceil((10 * cost) / rate);
}

// tick is the last fully resolved tick. Even the opening frame runs all six phases.
export function startBatchScenario(
	seed: number,
	config: BatchBlastConfig,
	openingActions: BatchBlastAction[] = [],
): BatchBlastState {
	const arrivals = [...config.arrivals].sort(
		(a, b) => a.arrivedTick - b.arrivedTick || a.id.localeCompare(b.id),
	);
	const state: BatchBlastState = {
		level: config.level,
		seed: seed >>> 0,
		tick: -1,
		config: { ...config, arrivals },
		operations: {},
		nextArrival: 0,
		ingress: [],
		chain: [],
		head: -1,
		match: null,
		processor: null,
		batches: [],
		actionLog: [],
		pendingActions: [],
		events: [],
		started: false,
		finished: false,
		metrics: {
			timelySuccess: 0,
			failed: 0,
			overflow: 0,
			escaped: 0,
			longestCascade: 0,
			workUnits: 0,
			sentOperationCount: 0,
			dispatchedBatches: 0,
			completedOperations: 0,
			latencies: [],
			comboOperations: 0,
		},
	};
	for (const action of openingActions) queueBatchBlastAction(state, action);
	return stepBatchBlast(state);
}
export function createBatchBlast(seed: number, level: BatchBlastLevel) {
	return startBatchScenario(seed, createBatchLevelConfig(level, seed));
}
export function queueBatchBlastAction(
	state: BatchBlastState,
	action: BatchBlastAction,
) {
	if (state.finished) return;
	const record = {
		...action,
		tick: state.tick + 1,
		sequence: state.actionLog.length,
	};
	state.actionLog.push(record);
	state.pendingActions.push(record);
}
function event(
	state: BatchBlastState,
	type: BlastEvent["type"],
	ids: string[],
	message?: string,
) {
	state.events.push({ type, ids, tick: state.tick, message });
	if (state.events.length > 28) state.events.shift();
}
function removeChain(state: BatchBlastState, index: number, count: number) {
	state.chain.splice(index, count);
	state.head = state.chain.length
		? Math.max(state.chain.length - 1, state.head - count)
		: -1;
}
function insertChain(state: BatchBlastState, index: number, id: string) {
	state.chain.splice(index, 0, id);
	state.operations[id].status = "chain";
	state.head = Math.min(state.config.chainCapacity - 1, state.head + 1);
}
export function getDispatchPreview(state: BatchBlastState, id: string) {
	const index = state.chain.indexOf(id);
	let start = index,
		end = index + 1;
	if (index >= 0) {
		const group = state.operations[id].group;
		while (
			start > 0 &&
			state.operations[state.chain[start - 1]].group === group
		)
			start--;
		while (
			end < state.chain.length &&
			state.operations[state.chain[end]].group === group
		)
			end++;
	}
	const ids =
		index < 0
			? []
			: state.chain.slice(
					Math.max(start, end - state.config.maxBatchSize),
					end,
				);
	const cost = ids.length
		? batchCost(
				ids.map((key) => state.operations[key]),
				state.config.overhead,
			)
		: 0;
	return {
		ids,
		cost,
		baseline: ids.length ? cost + (ids.length - 1) * state.config.overhead : 0,
		finishTick: state.tick + batchDurationTicks(cost, state.config.workerRate),
	};
}
function markMatch(state: BatchBlastState, id: string, depth: number) {
	const { ids } = getDispatchPreview(state, id);
	if (ids.length >= 3)
		state.match = { ids, depth, due: state.tick + (depth === 1 ? 5 : 8) };
}
function shoot(state: BatchBlastState, action: ShootAction) {
	const { shotId, leftId, rightId } = action;
	const position = leftId === null ? 0 : state.chain.indexOf(leftId) + 1;
	const full = state.chain.length >= state.config.chainCapacity;
	if (
		full || state.match !== null ||
		!state.ingress.slice(0, 2).includes(shotId) ||
		(state.chain[position - 1] ?? null) !== leftId ||
		(state.chain[position] ?? null) !== rightId
	) {
		event(
			state,
			"reject",
			[shotId],
			full
				? "Дорожка заполнена. Сначала отправь группу."
				: "Стык или заряд изменился. Выбери цель снова.",
		);
		return;
	}
	state.ingress.splice(state.ingress.indexOf(shotId), 1);
	insertChain(state, position, shotId);
	state.started = true;
	event(state, "shot", [shotId]);
	markMatch(state, shotId, 1);
}
function dispatch(
	state: BatchBlastState,
	operationId: string,
	automatic: boolean,
	depth = 0,
) {
	if (state.match && !automatic) return;
	if (state.processor) {
		event(
			state,
			"reject",
			[operationId],
			"Обработчик занят. Пока можно собирать следующую группу.",
		);
		return;
	}
	const { ids, cost, finishTick } = getDispatchPreview(state, operationId);
	if (!ids.length) {
		event(state, "reject", [operationId], "Эта посылка уже покинула дорожку.");
		return;
	}
	const batch: Batch = {
		id: "B-" + (state.batches.length + 1),
		group: state.operations[ids[0]].group,
		operationIds: ids,
		dispatchedTick: state.tick,
		finishTick,
		costUnits: cost,
		automatic,
		depth,
	};
	const start = state.chain.indexOf(ids[0]);
	removeChain(state, start, ids.length);
	if (depth > 0) {
		state.metrics.longestCascade = Math.max(state.metrics.longestCascade, depth);
		const left = state.chain[start - 1], right = state.chain[start];
		if (left && right && state.operations[left].group === state.operations[right].group)
			markMatch(state, left, depth + 1);
	}
	for (const id of ids) state.operations[id].status = "running";
	state.processor = { batch };
	state.started = true;
	state.batches.push(batch);
	state.metrics.workUnits += cost;
	state.metrics.sentOperationCount += ids.length;
	state.metrics.dispatchedBatches++;
	event(state, "dispatch", ids);
}
function fail(
	state: BatchBlastState,
	op: Operation,
	reason: NonNullable<Operation["failure"]>,
) {
	op.status = "failed";
	op.failure = reason;
	state.metrics.failed++;
	if (reason === "overflow") state.metrics.overflow++;
	if (reason === "exit") state.metrics.escaped++;
	event(state, "failed", [op.id]);
}
function completeBatch(state: BatchBlastState) {
	const batch = state.processor?.batch;
	if (!batch || batch.finishTick !== state.tick) return;
	for (const id of batch.operationIds) {
		const op = state.operations[id];
		op.finishedTick = state.tick;
		if (op.status === "failed") continue;
		op.status = "success";
		state.metrics.timelySuccess++;
		state.metrics.latencies.push(state.tick - op.arrivedTick);
		if (batch.operationIds.length >= 3) state.metrics.comboOperations++;
	}
	state.metrics.completedOperations += batch.operationIds.length;
	state.processor = null;
	event(state, "complete", batch.operationIds);
}
function expire(state: BatchBlastState) {
	for (const id of [
		...state.ingress,
		...state.chain,
		...(state.processor?.batch.operationIds ?? []),
	]) {
		const op = state.operations[id];
		if (op.deadlineTick > state.tick || op.status === "failed") continue;
		if (op.status === "chain") removeChain(state, state.chain.indexOf(id), 1);
		if (op.status === "ingress")
			state.ingress.splice(state.ingress.indexOf(id), 1);
		fail(state, op, "deadline");
	}
}
function acceptArrivals(state: BatchBlastState) {
	const { arrivals, ingressCapacity } = state.config;
	while (
		state.nextArrival < arrivals.length &&
		arrivals[state.nextArrival].arrivedTick === state.tick
	) {
		const op: Operation = {
			...arrivals[state.nextArrival++],
			status: "ingress",
		};
		state.operations[op.id] = op;
		if (op.source === "belt") {
			if (state.chain.length >= state.config.chainCapacity) fail(state, op, "overflow");
			else insertChain(state, state.tick === 0 ? state.chain.length : 0, op.id);
		} else if (state.ingress.length < ingressCapacity) state.ingress.push(op.id);
		else fail(state, op, "overflow");
	}
}
function resolveInput(state: BatchBlastState) {
	let shotRequested = false,
		dispatchRequested = false;
	for (const action of state.pendingActions) {
		if (action.type === "shoot" && !shotRequested) {
			shotRequested = true;
			shoot(state, action);
		}
		if (action.type === "dispatch" && !dispatchRequested) {
			dispatchRequested = true;
			dispatch(state, action.operationId, false);
		}
	}
	state.pendingActions = [];
}
function advanceTrack(state: BatchBlastState) {
	const match = state.match;
	if (match) {
		const start = state.chain.indexOf(match.ids[0]);
		if (start < 0 || !match.ids.every((id, i) => state.chain[start + i] === id)) {
			state.match = null;
		} else if (state.tick >= match.due && !state.processor) {
			state.match = null;
			dispatch(state, match.ids[0], true, match.depth);
		}
	}
	// The belt retracts after a batch. A parcel that reaches the last mark has
	// one further belt step in which the player can save it.
	if (!state.chain.length || state.match || state.tick <= 0 || state.tick % state.config.headStepTicks !== 0) return;
	if (state.head < state.config.chainCapacity - 1) state.head++;
	else {
		const tail = state.chain.length - 1;
		const op = state.operations[state.chain[tail]];
		removeChain(state, tail, 1);
		fail(state, op, "exit");
	}
}
export function stepBatchBlast(state: BatchBlastState, ticks = 1) {
	for (let i = 0; i < ticks && !state.finished; i++) {
		state.tick++;
		completeBatch(state);
		expire(state);
		acceptArrivals(state);
		resolveInput(state);
		advanceTrack(state);
		state.finished =
			state.nextArrival === state.config.arrivals.length &&
			!state.ingress.length &&
			!state.chain.length &&
			!state.processor;
	}
	return state;
}

export { getBatchBlastResult, type BatchBlastResult } from "../batch/metrics";
export { replayBatchBlast } from "../batch/replay";
