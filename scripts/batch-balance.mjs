import { runnerImport } from "vite";

const {
	module: { runBaseline, BASELINE_POLICIES },
} = await runnerImport("./src/batch/baseline.ts");
const seed = Number(process.argv[2] ?? 1207);
console.log("Seed", seed);
const rows = [1, 2, 3].flatMap((level) =>
	BASELINE_POLICIES.map((id) => {
		const r = runBaseline(level, seed, id);
		return {
			level,
			policy: id,
			timely: r.timelySuccess,
			failed: r.failed,
			overflow: r.overflow,
			escaped: r.escaped,
			longestCascade: r.longestCascade,
			work: r.workUnits,
			saved: r.savedWorkUnits,
			mean: r.meanBatchSize.toFixed(2),
			p95s: r.p95Latency == null ? null : r.p95Latency / 10,
			medal: r.medal,
		};
	}),
);
console.table(rows);
