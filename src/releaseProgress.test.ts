import { afterEach, beforeEach, expect, it, vi } from "vitest";
import routes from "../tests/fixtures/release-routes.json";
import {
	campaign,
	initial,
	replay,
	type Level,
	type State,
} from "./sim/releaseManager";
import {
	campaignScore,
	clearRelease,
	readRelease,
	releaseScore,
	saveRelease,
	type Run,
} from "./releaseProgress";

const database = new Map<string, string>();
const key = "dsa.release-manager.2";

beforeEach(() => {
	database.clear();
	vi.stubGlobal("localStorage", {
		getItem: (k: string) => database.get(k) ?? null,
		setItem: (k: string, value: string) => database.set(k, value),
		removeItem: (k: string) => database.delete(k),
	});
	clearRelease();
});
afterEach(() => vi.unstubAllGlobals());

function attempt(
	s: State,
	deadline: number | null = null,
	finishedAt: number | null = null,
): Run {
	return { level: s.level, seed: s.seed, log: s.log, deadline, finishedAt };
}

it("засчитывает каждый из десяти релизов ровно один раз", () => {
	for (const number of Object.keys(routes)) {
		const level = Number(number) as Level;
		const state = replay(level, 1207, routes[level]);
		const deadline = campaign[level].timeLimitSeconds === null ? null : 50_000;
		expect(state.status).toBe("won");
		saveRelease(state, attempt(state, deadline, 49_000));
	}
	const progress = readRelease();
	expect(Object.keys(progress.bests)).toHaveLength(10);
	expect(campaignScore(progress)).toBe(10_000);
	expect(progress.last?.level).toBe(10);
});

it("сравнивает очки независимо от seed, сохраняет более слабую попытку как последнюю", () => {
	const slower = replay(1, 40, ["wait", ...routes[1]]);
	const onPar = replay(1, 51, routes[1]);
	const even = replay(1, 3, routes[1]);
	saveRelease(slower, attempt(slower, null, 10));
	expect(readRelease().bests[1]?.score).toBe(950);
	saveRelease(onPar, attempt(onPar, null, 900));
	saveRelease(even, attempt(even, null, 2));
	const progress = saveRelease(slower, attempt(slower, null, 5000));
	expect(progress.last?.seed).toBe(40);
	expect(progress.bests[1]).toMatchObject({ seed: 51, score: 1000 });
	expect(campaignScore(progress)).toBe(1000);
	expect(releaseScore({ ...onPar, turn: 99 })).toBe(500);
	expect(releaseScore({ ...onPar, turn: 0 })).toBe(1000);
});

it("фиксирует победу только до дедлайна и не награждает истёкшую попытку", () => {
	const state = replay(4, 1, routes[4]);
	expect(state.status).toBe("won");
	for (const time of [null, 2000, 2001]) {
		const progress = saveRelease(state, attempt(state, 2000, time));
		expect(progress.bests[4]).toBeUndefined();
	}
	expect(
		saveRelease(state, attempt(state, null, 1900)).bests[4],
	).toBeUndefined();
	// A completed attempt may be restored long after its deadline.
	expect(saveRelease(state, attempt(state, 2000, 1999)).bests[4]?.score).toBe(
		1000,
	);
	const playing = initial(4, 5);
	const timedOut = attempt(playing, 2000, 2000);
	expect(saveRelease(playing, timedOut).last).toEqual(timedOut);
	expect(releaseScore(playing)).toBe(0);
});

it("восстанавливает бриф, инцидент и отмену с исходным дедлайном", () => {
	const start = initial(4, 12);
	const briefing = attempt(start);
	expect(saveRelease(start, briefing).last).toEqual(briefing);
	const incident = replay(4, 12, ["read-minor"]);
	expect(incident.status).toBe("incident");
	const stopped = attempt(incident, 1000, 800);
	saveRelease(incident, stopped);
	expect(readRelease().last).toEqual(stopped);
	const undo = replay(4, 12, incident.log.slice(0, -1));
	const resumed = attempt(undo, stopped.deadline);
	expect(saveRelease(undo, resumed)).toEqual({ last: resumed, bests: {} });
});

it("отбрасывает повреждённые записи, сохраняя корректные результаты", () => {
	const s = replay(1, 41, routes[1]);
	const valid = { ...attempt(s, null, 10), score: 1000 };
	const bad = replay(4, 2, routes[4]);
	const timed = { ...attempt(bad, 500, 20), score: 1000 };
	database.set(
		key,
		JSON.stringify({
			last: { ...valid, log: ["no-such-action"] },
			bests: {
				1: valid,
				2: valid,
				3: { ...valid, level: 3 },
				4: { ...timed, finishedAt: 500 },
				11: valid,
			},
		}),
	);
	expect(readRelease()).toEqual({ bests: { 1: valid } });
	const forged = { ...valid, score: 999 };
	database.set(
		key,
		JSON.stringify({
			last: { ...timed, deadline: "500" },
			bests: { 1: forged },
		}),
	);
	expect(readRelease()).toEqual({ bests: {} });
	database.set(key, "{");
	expect(readRelease()).toEqual({ bests: {} });
});

it("сохраняет прогресс в памяти при отказе хранилища и позволяет его очистить", () => {
	const state = replay(1, 41, routes[1]);
	const run = attempt(state, null, 123);
	vi.spyOn(localStorage, "setItem").mockImplementation(() => {
		throw Error("quota");
	});
	const progress = saveRelease(state, run);
	expect(readRelease()).toEqual(progress);
	expect(campaignScore(progress)).toBe(1000);
	clearRelease();
	expect(readRelease()).toEqual({ bests: {} });
	vi.stubGlobal("localStorage", undefined);
	expect(saveRelease(state, run).last).toEqual(run);
	clearRelease();
	expect(readRelease()).toEqual({ bests: {} });
});

it("проверяет сохранённый журнал после перезапуска, не засчитывает действия после победы", () => {
	const state = replay(1, 5, routes[1]);
	const run = attempt(state, null, 1500);
	saveRelease(state, run);
	const stored = database.get(key)!;
	clearRelease();
	database.set(key, stored);
	expect(readRelease()).toEqual({
		last: run,
		bests: { 1: { ...run, score: 1000 } },
	});
	database.set(
		key,
		JSON.stringify({ last: { ...run, log: [...run.log, "wait"] } }),
	);
	expect(readRelease().last).toBeUndefined();
});
