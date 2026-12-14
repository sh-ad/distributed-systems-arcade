import { retryLevels, type Level } from "./campaign";
export type { Level } from "./campaign";
export type Medal = "gold" | "silver" | "bronze";
export const medalNames = {
	gold: "Золото",
	silver: "Серебро",
	bronze: "Бронза",
};
export type Progress = {
	muted: boolean;
	medals: Partial<Record<Level, Medal>>;
};
const key = "dsa.retry-defense.1";
export function readProgress(): Progress {
	const empty: Progress = { muted: true, medals: {} };
	try {
		const data = JSON.parse(localStorage.getItem(key) ?? "null");
		if (!data) return empty;
		return {
			muted: data.muted !== false,
			medals: Object.fromEntries(
				Object.entries(data.medals ?? {}).filter(
					([l, m]) =>
						retryLevels.includes(Number(l) as Level) &&
						typeof m === "string" &&
						Object.hasOwn(medalNames, m),
				),
			),
		};
	} catch {
		return empty;
	}
}
export function saveProgress(data: Progress) {
	try {
		localStorage.setItem(key, JSON.stringify(data));
	} catch {
		/* Optional storage. */
	}
}
export function preferredLevel(p: Progress): Level {
	return retryLevels.find((l) => !p.medals[l]) ?? 6;
}
