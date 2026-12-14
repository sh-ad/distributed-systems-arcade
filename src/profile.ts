import {
	decide, roundLevels,
	initExactlyOnce,
	nextDelivery,
	type Decision,
	type ExactlyOnceState,
	type Level,
} from "./sim/exactlyOnce";

export type Mode = "практика" | "испытание";
export type Tape = {
	level: Level;
	seed: number;
	mode: Mode;
	actions: Decision[];
	feedback: boolean;
};
export type Award = {
	level: Level;
	seed: number;
	mode: Mode;
	score: number;
	medal: string;
	incident: string;
};
export type Profile = {
	version: 6;
	last?: Tape;
	failures: Partial<Record<Level, Tape>>;
	awards: Record<string, Award>;
	muted: boolean;
};
const key = "dsa.arcade.6";
export const emptyProfile = (): Profile => ({
	version: 6,
	failures: {},
	awards: {},
	muted: true,
});
let memory = emptyProfile();
let memoryOnly = false;

export function tapeOf(state: ExactlyOnceState, mode: Mode = "практика"): Tape {
	return {
		level: state.level,
		seed: state.seed,
		mode,
		actions: state.decisions.map((d) => d.action),
		feedback: state.feedback,
	};
}
export function rebuild(tape: Tape) {
	let state = initExactlyOnce(tape.seed, tape.level);
	for (const [i, action] of tape.actions.entries()) {
		state = decide(state, action);
		if (i < tape.actions.length - 1 || !tape.feedback)
			state = nextDelivery(state);
	}
	return state;
}
function validLevelMode(t: { level: Level; mode: Mode; seed: number }) {
	return (
		t &&
		roundLevels.includes(t.level) &&
		["практика", "испытание"].includes(t.mode) &&
		Number.isInteger(t.seed) &&
		t.seed >= 0 &&
		t.seed <= 0xffffffff
	);
}
function validTape(t: Tape) {
	return (
		validLevelMode(t) &&
		Array.isArray(t.actions) &&
		t.actions.length <= initExactlyOnce(t.seed, t.level).events.length &&
		t.actions.every((a) => a === "credit" || a === "skip" || a === "timeout") &&
		typeof t.feedback === "boolean" &&
		(!t.feedback || t.actions.length > 0)
	);
}
export function readProfile(): Profile {
	if (memoryOnly) return memory;
	let raw: string | null;
	try {
		raw = localStorage.getItem(key);
	} catch {
		memoryOnly = true;
		return memory;
	}
	try {
		const data = JSON.parse(raw ?? "null") as Profile | null;
		if (data?.version !== 6) return emptyProfile();
		const p = emptyProfile();
		if (data.last && validTape(data.last)) p.last = data.last;
		p.failures = Object.fromEntries(
			Object.entries(data.failures ?? {}).filter(
				([l, t]) => validTape(t) && Number(l) === t.level,
			),
		);
		p.awards = Object.fromEntries(
			Object.entries(data.awards ?? {}).filter(
				([, a]) =>
					validLevelMode(a) &&
					Number.isInteger(a.score) &&
					a.score >= 0 &&
					a.score <= 1000 &&
					typeof a.incident === "string",
			),
		);
		p.muted = data.muted !== false;
		memory = p;
		return p;
	} catch {
		return emptyProfile();
	}
}
export function storeProfile(profile: Profile) {
	memory = profile;
	try {
		localStorage.setItem(key, JSON.stringify(profile));
		memoryOnly = false;
	} catch {
		memoryOnly = true;
	}
}
