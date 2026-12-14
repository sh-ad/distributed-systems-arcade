import { initExactlyOnce, type Level } from "./sim/exactlyOnce";
export const freshSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

export function readCheckpoint<T>(game: string): T | undefined {
	try { return JSON.parse(sessionStorage.getItem("dsa.session." + game) ?? "null") ?? undefined; }
	catch { return undefined; }
}
export function saveCheckpoint(game: string, value: unknown) {
	try { sessionStorage.setItem("dsa.session." + game, JSON.stringify(value)); } catch { /* Storage is optional. */ }
}
export function nextScenarioSeed(game: string, level: number) {
	const key = "recent." + game + "." + level;
	const previous = readCheckpoint<string>(key);
	for (;;) {
		const seed = freshSeed();
		let signature = String(seed);
		if (game === "batch-blast") signature = String(seed % 32);
		if (game === "retry-storm") signature = String((seed >>> 12) % 3);
		if (game === "release-manager") signature = String((seed >>> 5) % 2) + ":" + (seed & 1);
		if (game === "exactly-once" && level >= 1 && level <= 6) {
			const seen = new Set<string>();
			signature = initExactlyOnce(seed, level as Level).events.map(({id}) => {
				const repeat = seen.has(id);
				seen.add(id);
				return repeat ? "0" : "1";
			}).join("");
		}
		if (signature === previous) continue;
		saveCheckpoint(key, signature);
		return seed;
	}
}
export function launchSeed(game: string, level: number, ticket: string | null) {
	const key = "launch." + game;
	const last = readCheckpoint<{level:number; ticket:string | null; seed:number}>(key);
	if (last && last.level === level && last.ticket === ticket) return last.seed;
	const seed = nextScenarioSeed(game, level);
	saveCheckpoint(key, {level, ticket, seed});
	return seed;
}
