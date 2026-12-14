import { afterEach, expect, it, vi } from "vitest";
import {
	batchStorageKey,
	readBatchProgress,
	recordBatchRound,
} from "./progress";
import {
	createBatchBlast,
	queueBatchBlastAction,
	stepBatchBlast,
} from "../sim/batchBlast";
import { replayBatchBlast } from "./replay";

function localProfile() {
	const map = new Map<string, string>();
	vi.stubGlobal("localStorage", {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => map.set(key, value),
	});
	return map;
}
afterEach(() => vi.unstubAllGlobals());
it("сохраняет последнее прохождение даже при предыдущем более высоком рекорде", () => {
	localProfile();
	const s = createBatchBlast(1207, 1);
	queueBatchBlastAction(s, { type: "dispatch", operationId: s.chain[0] });
	stepBatchBlast(s, 2000);
	const award = {
		level: s.level,
		seed: s.seed,
		medal: "gold" as const,
		score: 6000,
	};
	const tape = {
		level: s.level,
		seed: s.seed,
		tick: s.tick,
		actions: s.actionLog,
	};
	recordBatchRound(award, { ...tape, actions: [] });
	recordBatchRound({ ...award, medal: "bronze", score: 10 }, tape);
	const loaded = readBatchProgress();
	expect(loaded.bests).toEqual([award]);
	expect(loaded.last).toEqual(tape);
	expect(
		replayBatchBlast(
			loaded.last!.seed,
			loaded.last!.level,
			loaded.last!.actions,
			loaded.last!.tick,
		),
	).toEqual(s);
});
it("открывает зал даже при повреждённой локальной записи", () => {
	const map = localProfile();
	map.set(batchStorageKey, "{");
	expect(readBatchProgress().last).toBeNull();
	map.set(
		batchStorageKey,
		JSON.stringify({
			sound: true,
			last: {
				level: 1,
				seed: 0,
				tick: 50,
				actions: [{ type: "shoot", tick: 1, sequence: 0, shotId: "1" }],
			},
		}),
	);
	expect(readBatchProgress()).toMatchObject({ sound: true, last: null });
});
