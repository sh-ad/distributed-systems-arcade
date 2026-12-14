import {
	campaign,
	isReleaseLevel,
	replay,
	type Level,
	type State,
} from "./sim/releaseManager";

const key = "dsa.release-manager.2";
export type Run = {
	handoff?: boolean;
	practice?: boolean;
	level: Level;
	seed: number;
	log: string[];
	deadline: number | null;
	finishedAt: number | null;
};
export type Award = Run & { score: number };
export type Progress = { last?: Run; bests: Partial<Record<Level, Award>> };

let memory: Progress = { bests: {} };
let cachedJson: string | null = null;
let memoryOnly = false;

export function releaseScore(s: State): number {
	if (s.status !== "won") return 0;
	const extra = Math.max(0, s.turn - campaign[s.level].parTurns);
	return Math.max(500, 1000 - 50 * extra);
}

export function campaignScore(progress: Progress): number {
	return Object.values(progress.bests).reduce(
		(sum, award) => sum + award.score,
		0,
	);
}

function isTimestamp(value: unknown): boolean {
	return (
		value === null ||
		(typeof value === "number" && Number.isSafeInteger(value) && value >= 0)
	);
}

function isRun(value: unknown): value is Run {
	if (!value || typeof value !== "object") return false;
	const r = value as Run;
	return (
		isReleaseLevel(r.level) &&
		Number.isSafeInteger(r.seed) &&
		Array.isArray(r.log) &&
		r.log.length <= campaign[r.level].limit + Number(!!r.handoff) &&
		r.log.every((action) => typeof action === "string") &&
		isTimestamp(r.deadline) &&
		isTimestamp(r.finishedAt) &&
		(campaign[r.level].timeLimitSeconds === null
			? r.deadline === null
			: r.deadline !== null || (r.log.length === 0 && r.finishedAt === null))
	);
}

function expired(run: Run): boolean {
	return (
		run.deadline !== null &&
		run.finishedAt !== null &&
		run.finishedAt >= run.deadline
	);
}

function consistent(s: State, run: Run): boolean {
	return (
		s.level === run.level &&
		s.seed === run.seed &&
		s.log.length === run.log.length &&
		s.log.every((action, i) => action === run.log[i]) &&
		(s.status === "playing"
			? run.finishedAt === null || expired(run)
			: run.finishedAt !== null)
	);
}

function decode(raw: string | null): Progress {
	const progress: Progress = { bests: {} };
	if (!raw) return progress;
	let data: { last?: unknown; bests?: Record<string, unknown> } | null;
	try {
		data = JSON.parse(raw);
	} catch {
		return progress;
	}
	if (isRun(data?.last)) {
		const r = data.last;
		if (consistent(replay(r.level, r.seed, r.log, r.handoff), r)) progress.last = r;
	}
	for (const level of Object.keys(campaign)) {
		const award = data?.bests?.[level];
		if (!isRun(award) || award.practice || award.level !== Number(level) || expired(award))
			continue;
		const result = replay(award.level, award.seed, award.log, award.handoff);
		const score = releaseScore(result);
		if (
			score &&
			consistent(result, award) &&
			"score" in award &&
			award.score === score
		) {
			progress.bests[award.level] = { ...award, score };
		}
	}
	return progress;
}

export function readRelease(): Progress {
	if (!memoryOnly) {
		try {
			const raw = localStorage.getItem(key);
			if (raw !== cachedJson) {
				memory = decode(raw);
				cachedJson = raw;
			}
		} catch {
			memoryOnly = true;
		}
	}
	return structuredClone(memory);
}

export function saveRelease(s: State, run: Run): Progress {
	const progress = readRelease();
	if (!isRun(run) || !consistent(s, run)) return progress;
	progress.last = run;
	const score = run.practice || expired(run) ? 0 : releaseScore(s);
	if (score > (progress.bests[s.level]?.score ?? 0)) {
		progress.bests[s.level] = { ...run, score };
	}
	memory = structuredClone(progress);
	if (!memoryOnly) {
		try {
			const raw = JSON.stringify(progress);
			localStorage.setItem(key, raw);
			cachedJson = raw;
		} catch {
			memoryOnly = true;
		}
	}
	return progress;
}

export function clearRelease(): void {
	memory = { bests: {} };
	cachedJson = null;
	try {
		localStorage.removeItem(key);
		memoryOnly = false;
	} catch {
		memoryOnly = true;
	}
}
