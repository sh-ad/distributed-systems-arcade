import {
	createBatchBlast,
	getBatchBlastResult,
	getDispatchPreview,
	queueBatchBlastAction,
	stepBatchBlast,
	type BatchBlastState,
} from "../sim/batchBlast";
import type { BatchBlastLevel } from "./levelConfig";

export const BASELINE_POLICIES = [
	"singleton",
	"flush-at-3",
	"max-batch",
	"earliest-deadline",
	"mixed",
] as const;
export type BaselinePolicyId = (typeof BASELINE_POLICIES)[number];

// A policy sees the board only every 1.2 seconds and makes one gesture at a time.
const REACTION_TICKS = 12;

function boardRuns(state: BatchBlastState) {
	return state.chain
		.filter(
			(id, index) =>
				index === 0 ||
				state.operations[id].group !==
					state.operations[state.chain[index - 1]].group,
		)
		.map((id) => {
			const { ids, finishTick } = getDispatchPreview(state, id);
			const earliest = Math.min(
				...ids.map((op) => state.operations[op].deadlineTick),
			);
			return { id, size: ids.length, earliest, slack: earliest - finishTick };
		});
}

function chooseDispatch(state: BatchBlastState, policy: BaselinePolicyId) {
	if (state.processor) return;
	const runs = boardRuns(state);
	if (!runs.length) return;
	const urgent = [...runs].sort((a, b) => a.earliest - b.earliest)[0];
	const largest = [...runs].sort(
		(a, b) => b.size - a.size || a.earliest - b.earliest,
	)[0];
	switch (policy) {
		case "singleton":
			return runs.at(-1)?.id;
		case "earliest-deadline":
			return urgent.id;
		case "max-batch":
			return largest.size >= state.config.maxBatchSize ? largest.id : undefined;
		case "flush-at-3":
			return largest.size >= 3 ? largest.id : undefined;
		case "mixed":
			if (urgent.slack <= REACTION_TICKS * 3) return urgent.id;
			return largest.size >= 3 ? largest.id : undefined;
	}
}

function shoot(state: BatchBlastState, policy: BaselinePolicyId) {
	const shotId = state.ingress[0];
	if (!shotId || state.chain.length >= state.config.chainCapacity) return;
	const group = state.operations[shotId].group;
	const match = state.chain
		.map((id) => state.operations[id].group)
		.lastIndexOf(group);
	// The singleton player fires at the entrance. Other players join a visible colour.
	const position = policy === "singleton" ? 0 : match + 1;
	queueBatchBlastAction(state, {
		type: "shoot",
		shotId,
		leftId: state.chain[position - 1] ?? null,
		rightId: state.chain[position] ?? null,
	});
}

export function runBaseline(
	level: BatchBlastLevel,
	seed: number,
	policy: BaselinePolicyId,
) {
	const state = createBatchBlast(seed, level);
	const deadline = Math.max(
		...state.config.arrivals.map((op) => op.deadlineTick),
	);
	while (!state.finished) {
		if (state.tick > deadline + 100)
			throw new Error(
				"Уровень не завершился после последнего срока и обработки",
			);
		if (!state.match && state.tick % REACTION_TICKS === 0) {
			const operationId = chooseDispatch(state, policy);
			if (operationId)
				queueBatchBlastAction(state, { type: "dispatch", operationId });
			else shoot(state, policy);
		}
		stepBatchBlast(state);
	}
	return getBatchBlastResult(state);
}
