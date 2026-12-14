export type Player = { first: string; last: string; code?: string };
const key = "dsa.player";
let session: Player | null = null;

export function cleanName(value: string) {
	return value.normalize("NFC").trim().replace(/\s+/gu, " ");
}
export function readPlayer(): Player | null {
	try {
		const data = JSON.parse(localStorage.getItem(key) ?? "null");
		if (typeof data?.first === "string" && typeof data.last === "string" && cleanName(data.first) && cleanName(data.last)) return data.code ? data : savePlayer(data);
	} catch { /* Storage can be unavailable in a local file. */ }
	return session;
}
const rosterKey = "dsa.participants";
let roster: Player[] = [];

export function participants(): Player[] {
	try { roster = JSON.parse(localStorage.getItem(rosterKey) ?? "[]"); } catch { /* Session fallback. */ }
	const current = readPlayer();
	return current && !roster.some(person => person.code === current.code) ? [...roster, current] : roster;
}

export function selectPlayer(player: Player) {
	session = player;
	try { localStorage.setItem(key, JSON.stringify(player)); } catch { /* Session fallback. */ }
	return player;
}

export function savePlayer(player: Player) {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
	let code: string;
	try { roster = JSON.parse(localStorage.getItem(rosterKey) ?? "[]"); } catch { /* Session fallback. */ }
	do {
		const bytes = crypto.getRandomValues(new Uint8Array(5));
		code = Array.from(bytes, byte => alphabet[byte % alphabet.length]).join("");
	} while (roster.some(person => person.code === code));
	const saved = { ...player, code };
	roster = [...roster, saved];
	try { localStorage.setItem(rosterKey, JSON.stringify(roster)); } catch { /* Session fallback. */ }
	return selectPlayer(saved);
}
