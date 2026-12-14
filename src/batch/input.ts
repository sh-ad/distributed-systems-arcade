/** Positions follow the rail from the feed, around both bends, to the edge. */
export type Point = { x: number; y: number };
export const WIDTH = 360;
export const HEIGHT = 330;
export const stations: Point[] = [
	{ x: 49, y: 48 },
	{ x: 108, y: 48 },
	{ x: 167, y: 48 },
	{ x: 226, y: 48 },
	{ x: 285, y: 48 },
	{ x: 333, y: 103 },
	{ x: 285, y: 158 },
	{ x: 225, y: 158 },
	{ x: 165, y: 158 },
	{ x: 105, y: 158 },
	{ x: 48, y: 213 },
	{ x: 105, y: 268 },
	{ x: 165, y: 268 },
	{ x: 225, y: 268 },
];
export const entrance = { x: 2, y: 48 };
export const railEnd = { x: 308, y: 268 };
export const receiver = { x: 286, y: 209 };
export const bin = { x: 46, y: 305 };
export const muzzle = { x: 169, y: 99 };
export const mid = (a: Point, b: Point): Point => ({
	x: (a.x + b.x) / 2,
	y: (a.y + b.y) / 2,
});
export type Gap = { leftId: string | null; rightId: string | null };
export function gapKey(g: Gap) {
	return JSON.stringify([g.leftId, g.rightId]);
}
export function shotTargets(chain: string[], head: number) {
	const tail = head - chain.length + 1;
	return Array.from({ length: chain.length + 1 }, (_, i) => {
		const left = stations[tail + i - 1] ?? entrance;
		const right = stations[tail + i] ?? railEnd;
		const p = chain.length ? mid(left, right) : stations[0];
		const gap: Gap = {
			leftId: chain[i - 1] ?? null,
			rightId: chain[i] ?? null,
		};
		return { ...p, gap, key: gapKey(gap) };
	});
}
