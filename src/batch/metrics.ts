import type { BatchBlastState } from "../sim/batchBlast";

export function getBatchBlastResult(state: BatchBlastState) {
	const m = state.metrics;
	const { overhead, arrivals, medalThresholds, workLimit } = state.config;
	const savedWorkUnits =
		overhead * (m.sentOperationCount - m.dispatchedBatches);
	const totalArrivals = arrivals.length;
	const onTimeRate = totalArrivals ? m.timelySuccess / totalArrivals : 0;
	let medal: "none" | "bronze" | "silver" | "gold" = "none";
	if (totalArrivals && state.finished) {
		if (
			onTimeRate >= medalThresholds.gold &&
			m.workUnits <= (workLimit ?? Infinity)
		)
			medal = "gold";
		else if (onTimeRate >= medalThresholds.silver) medal = "silver";
		else if (onTimeRate >= medalThresholds.bronze) medal = "bronze";
	}
	const ordered = [...m.latencies].sort((a, b) => a - b);
	return {
		timelySuccess: m.timelySuccess,
		totalArrivals,
		failed: m.failed,
		overflow: m.overflow,
		escaped: m.escaped,
		longestCascade: m.longestCascade,
		workUnits: m.workUnits,
		savedWorkUnits,
		baseline: m.workUnits + savedWorkUnits,
		onTimeRate,
		meanBatchSize: m.dispatchedBatches
			? m.sentOperationCount / m.dispatchedBatches
			: 0,
		p95Latency: ordered[Math.ceil(0.95 * ordered.length) - 1] ?? null,
		throughput: state.tick > 0 ? (m.completedOperations * 10) / state.tick : 0,
		score: 100 * m.timelySuccess + 2 * savedWorkUnits,
		comboScore: m.comboOperations,
		medal,
	};
}
export type BatchBlastResult = ReturnType<typeof getBatchBlastResult>;
