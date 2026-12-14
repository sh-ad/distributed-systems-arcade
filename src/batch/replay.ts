import { batchLevels } from "./levelConfig";
import {
	createBatchBlast,
	queueBatchBlastAction,
	stepBatchBlast,
	type ActionRecord,
} from "../sim/batchBlast";
import type { BatchBlastLevel } from "./levelConfig";

export function replayBatchBlast(
	seed: number,
	level: BatchBlastLevel,
	actions: readonly ActionRecord[],
	until: number,
) {
	const state = createBatchBlast(seed, level);
	for (const record of actions) {
		if (record.tick > until || state.finished) break;
		stepBatchBlast(state, record.tick - 1 - state.tick);
		queueBatchBlastAction(state, record);
	}
	return stepBatchBlast(state, until - state.tick);
}

export type BatchTape = {
	level: BatchBlastLevel;
	seed: number;
	tick: number;
	actions: ActionRecord[];
};
export function readTape(raw: unknown): BatchTape | null {
	if (!raw || typeof raw !== "object") return null;
	const tape = raw as Partial<BatchTape>;
	if (
		!(batchLevels as readonly number[]).includes(tape.level ?? 0) ||
		!Number.isInteger(tape.seed) ||
		!Number.isSafeInteger(tape.tick) ||
		!Array.isArray(tape.actions)
	)
		return null;
	if (tape.seed! < 0 || tape.seed! > 0xffffffff || tape.tick! < 0) return null;
	let previousTick = 0;
	for (const [index, action] of tape.actions.entries()) {
		if (
			!action ||
			!Number.isSafeInteger(action.tick) ||
			action.tick < 1 ||
			action.tick < previousTick ||
			action.tick > tape.tick! ||
			action.sequence !== index
		)
			return null;
		if (action.type === "shoot") {
			if (
				typeof action.shotId !== "string" ||
				!(action.leftId === null || typeof action.leftId === "string") ||
				!(action.rightId === null || typeof action.rightId === "string")
			)
				return null;
		} else if (
			action.type !== "dispatch" ||
			typeof action.operationId !== "string"
		)
			return null;
		previousTick = action.tick;
	}
	return tape as BatchTape;
}
