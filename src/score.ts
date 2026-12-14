import { readProfile } from "./profile";
import { readNetworkProgress } from "./networkProgress";
import { readBatchProgress } from "./batch/progress";
import { readRelease } from "./releaseProgress";
import { gameBriefs, type ArcadeGame } from "./ui/gameBriefs";

import { cleanName, readPlayer, type Player } from "./player";

export type Attempt = { id?: string; seed?: number; player?: Player; round?: number; start: number; end?: number; points?: number };
const prefix = "dsa.score.1.";
const cache = new Map<string, string>();
function read<T>(key: string): T | undefined {
	try {
		return JSON.parse(localStorage.getItem(prefix + key) ?? "null") ?? undefined;
	} catch {
		return JSON.parse(cache.get(key) ?? "null") ?? undefined;
	}
}
function write(key: string, value: unknown) {
	const json = JSON.stringify(value);
	cache.set(key, json);
	try { localStorage.setItem(prefix + key, json); } catch { /* Session fallback. */ }
}
export function beginAttempt(game: ArcadeGame, time = Date.now()) {
	if (currentAttempt(game)?.end !== undefined) write("history", savedReceipts());
	write(game, { player: readPlayer() ?? undefined, start: Math.floor(time / 1000) });
}
export function currentAttempt(game: ArcadeGame) {
	return read<Attempt>(game);
}
export function bestScore(game: ArcadeGame) {
	const saved = read<number>(game + ".best");
	const scores: number[] = saved === undefined ? [] : [saved];
	if (game === "exactly-once") scores.push(...Object.values(readProfile().awards).map(a => a.score));
	if (game === "batch-blast") scores.push(...readBatchProgress().bests.map(a => a.score));
	if (game === "release-manager") scores.push(...Object.values(readRelease().bests).map(a => a.score));
	if (game === "network-sweeper") {
		const best = readNetworkProgress().best;
		if (best) scores.push(best);
	}
	return scores.length ? Math.max(...scores) : undefined;
}
export function finishAttempt(game: ArcadeGame, points: number, time = Date.now(), round?: number, seed?: number) {
	const run = currentAttempt(game);
	if (!run) return;
	if (run.end !== undefined) return run;
	const end = Math.max(run.start, Math.floor(time / 1000));
	const result = { ...run, end, points, round, seed, id: crypto.randomUUID() };
	write("history", [{ game, run: result }, ...savedReceipts()]);
	write(game, result);
	write(game + ".best", Math.max(bestScore(game) ?? 0, points));
	if (result.player?.code && !globalThis.navigator?.webdriver) {
		void resultFields(game, result).then(body => fetch(resultsEndpoint, {
			method: "POST", body, mode: "no-cors", credentials: "omit", keepalive: true, referrerPolicy: "no-referrer",
		})).catch(() => { /* The receipt can be resent from the records tab. */ });
	}
	return result;
}
export const resultsEndpoint = "https://docs.google.com/forms/d/e/1FAIpQLSem3zuGzsQc1cLc4xt2aC59ItEkKXGY52gqZVyclxE-VjUOQg/formResponse";

export async function resultFields(game: ArcadeGame, run: Attempt) {
	const code = run.player?.code;
	if (!run.player || !code) throw new Error("У попытки нет кода участника.");
	if (run.end === undefined || run.points === undefined) throw new Error("Попытка не завершена.");
	const seconds = run.end - run.start;
	const checksum = await checkCode(game, run.start, seconds, run.points, run.player);
	return new URLSearchParams({
		"entry.188013976": code,
		"entry.56381811": game,
		"entry.1077375706": String(run.round ?? ""),
		"entry.1786373935": new Date(run.start * 1000).toISOString(),
		"entry.1435222878": String(seconds),
		"entry.1923382787": String(run.points),
		"entry.1031876973": checksum,
		"entry.1789119721": run.id ?? [code, game, run.start, checksum].join("-"),
		"entry.424408468": String(run.seed ?? ""),
	});
}
export type SavedReceipt = { game: ArcadeGame; run: Attempt };
export function savedReceipts(): SavedReceipt[] {
	const history = read<SavedReceipt[]>("history") ?? [];
	for (const game of Object.keys(gameBriefs) as ArcadeGame[]) {
		const run = currentAttempt(game);
		if (run?.end === undefined || run.points === undefined) continue;
		if (!history.some(entry => entry.game === game && entry.run.start === run.start && entry.run.end === run.end && entry.run.points === run.points))
			history.push({game, run});
	}
	return history.sort((a, b) => (b.run.end ?? 0) - (a.run.end ?? 0));
}
export function clearScores() {
	write("history", []);
	for (const game of Object.keys(gameBriefs) as ArcadeGame[]) {
		write(game, null);
		write(game + ".best", null);
	}
}
export async function checkCode(game: ArcadeGame, start: number, seconds: number, points: number, player: Player) {
	const data = JSON.stringify(["DSA2", cleanName(player.first), cleanName(player.last), game, start, seconds, points]);
	const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data)));
	const value = new DataView(hash.buffer).getUint32(0) >>> 2;
	return value.toString(32).toUpperCase().padStart(6, "0");
}
