import type { Action } from "./sim/networkSweeper";

export const networkKey = "dsa.network-sweeper.1";

export function readNetworkProgress(): { best: number; actions: Action[] } {
	try {
		const data = JSON.parse(localStorage.getItem(networkKey) ?? "{}");
		return {
			best: [1, 2, 3].includes(data.best) ? data.best : 0,
			actions: Array.isArray(data.actions)
				? data.actions.filter((a: Action) => a && typeof a.type === "string")
				: [],
		};
	} catch {
		return { best: 0, actions: [] };
	}
}
