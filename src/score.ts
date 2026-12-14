import { readProfile } from "./profile";
import { readNetworkProgress } from "./networkProgress";
import { readBatchProgress } from "./batch/progress";
import { readRelease } from "./releaseProgress";
import { gameBriefs, type ArcadeGame } from "./ui/gameBriefs";

import { cleanName, readPlayer, type Player } from "./player";

export type Attempt = { player?: Player; round?: number; start: number; end?: number; points?: number };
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
export function finishAttempt(game: ArcadeGame, points: number, time = Date.now(), round?: number) {
	const run = currentAttempt(game);
	if (!run) return;
	if (run.end !== undefined) return run;
	const end = Math.max(run.start, Math.floor(time / 1000));
	const result = { ...run, end, points, round };
	write("history", [{ game, run: result }, ...savedReceipts()]);
	write(game, result);
	write(game + ".best", Math.max(bestScore(game) ?? 0, points));
	const template = import.meta.env.VITE_RESULTS_FORM;
	if (template && result.player?.code) {
		const player = result.player;
		const seconds = end - run.start;
		void checkCode(game, run.start, seconds, points, player).then(checksum => {
			const page = new URL(template);
			const values = [player.code, game, round, new Date(run.start * 1000).toISOString(), seconds, points, checksum, crypto.randomUUID(), new URLSearchParams(location.search).get("seed")];
			const body = new URLSearchParams();
			for (const [key, marker] of page.searchParams) {
				if (key.startsWith("entry.") && /^field[0-8]$/.test(marker))
					body.set(key, String(values[Number(marker.slice(5))] ?? ""));
			}
			page.search = "";
			page.pathname = page.pathname.replace(/viewform$/, "formResponse");
			return fetch(page, { method: "POST", body, mode: "no-cors", credentials: "omit", keepalive: true });
		}).catch(() => { /* The local receipt remains available offline. */ });
	}
	return result;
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
