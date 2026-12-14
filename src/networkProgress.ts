import { networkRounds, type Board, type Action } from "./sim/networkSweeper";

export const networkKey = "dsa.network-sweeper.2";
export type NetworkProgress = {
	board?: Board; round: number; actions: Action[]; prior: number; best: number;
	start: number; end: number | null;
};
export function readNetworkProgress(): NetworkProgress {
	try {
		const data = JSON.parse(localStorage.getItem(networkKey) ?? "null");
		if (data && Number.isInteger(data.round) && data.round >= 1 && data.round <= networkRounds &&
			Array.isArray(data.actions) && Number.isFinite(data.start) && Number.isInteger(data.prior) &&
			Number.isInteger(data.best) && (data.end === null || Number.isFinite(data.end))) return data;
	} catch { /* Start a new campaign when storage is unavailable. */ }
	return { round: 1, actions: [], prior: 0, best: 0, start: Date.now(), end: null };
}
