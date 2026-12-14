import { expect, it } from "vitest";
import { shotTargets, stations } from "./input";

it("каждая из 15 границ полного массива имеет отдельную зону 44×44 на экране шириной 360", () => {
	const chain = stations.map((_, i) => String(i));
	const targets = shotTargets(chain, 13);
	expect(targets).toHaveLength(15);
	for (const [i, target] of targets.entries()) {
		expect(target.gap).toEqual({
			leftId: chain[i - 1] ?? null,
			rightId: chain[i] ?? null,
		});
		expect(target.x).toBeGreaterThanOrEqual(22);
		expect(target.x).toBeLessThanOrEqual(338);
		for (const other of targets.slice(i + 1))
			expect(
				Math.max(Math.abs(other.x - target.x), Math.abs(other.y - target.y)),
			).toBeGreaterThanOrEqual(44);
	}
});
it("пустая дорожка имеет ровно одну точную цель", () => {
	expect(shotTargets([], -1)).toEqual([
		{
			...stations[0],
			gap: { leftId: null, rightId: null },
			key: "[null,null]",
		},
	]);
});
