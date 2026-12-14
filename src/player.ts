export type Player = { first: string; last: string };
const key = "dsa.player";
let session: Player | null = null;

export function cleanName(value: string) {
	return value.normalize("NFC").trim().replace(/\s+/gu, " ");
}
export function readPlayer(): Player | null {
	try {
		const data = JSON.parse(localStorage.getItem(key) ?? "null");
		if (typeof data?.first === "string" && typeof data.last === "string" && cleanName(data.first) && cleanName(data.last)) return data;
	} catch { /* Storage can be unavailable in a local file. */ }
	return session;
}
export function savePlayer(player: Player) {
	session = player;
	try { localStorage.setItem(key, JSON.stringify(player)); } catch { /* Keep this session playable. */ }
}
