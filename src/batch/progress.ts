import { batchLevels } from "./levelConfig";
import type { BatchBlastLevel as Level } from "./levelConfig";
import type { BatchBlastResult } from "./metrics";
import { readTape, type BatchTape } from "./replay";
export const medalText = {
	none: "Без медали",
	bronze: "Бронза",
	silver: "Серебро",
	gold: "Золото",
};
export const batchStorageKey = "dsa.batch-blast.2";
type Award = {
	level: Level;
	seed: number;
	score: number;
	medal: BatchBlastResult["medal"];
};
export type BatchProgress = {
	bests: Award[];
	last: BatchTape | null;
	sound: boolean;
	haptics: boolean;
};
export function readBatchProgress(): BatchProgress {
	try {
		const p = JSON.parse(localStorage.getItem(batchStorageKey) ?? "{}");
		return {
			last: readTape(p.last),
			sound: p.sound === true,
			haptics: p.haptics !== false,
			bests: Array.isArray(p.bests)
				? p.bests.filter(
						(a: Award) =>
							a &&
							(batchLevels as readonly number[]).includes(a.level) &&
							Number.isInteger(a.seed) &&
							Number.isFinite(a.score) &&
							Object.hasOwn(medalText, a.medal),
					)
				: [],
		};
	} catch {
		return { sound: false, haptics: true, bests: [], last: null };
	}
}
export function updateBatchProgress(
	update: (p: BatchProgress) => BatchProgress,
) {
	const p = update(readBatchProgress());
	try {
		localStorage.setItem(batchStorageKey, JSON.stringify(p));
	} catch {
		/* Storage may be unavailable. */
	}
	return p;
}
export function recordBatchRound(award: Award, last: BatchTape) {
	const rank = ["none", "bronze", "silver", "gold"];
	return updateBatchProgress((p) => {
		const other = p.bests.filter(
			(a) => a.level !== award.level || a.seed !== award.seed,
		);
		const old = p.bests.find(
			(a) => a.level === award.level && a.seed === award.seed,
		);
		if (
			old &&
			(rank.indexOf(old.medal) > rank.indexOf(award.medal) ||
				(old.medal === award.medal && old.score >= award.score))
		)
			return { ...p, last };
		return { ...p, last, bests: [...other, award] };
	});
}
