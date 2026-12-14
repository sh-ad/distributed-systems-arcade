import { describe, expect, it } from "vitest";
import { apply, clues, initial, world, networkRounds, roundWorld, speedBonus } from "./networkSweeper";
import { compatible, canWin } from "./networkSolver";

describe("Network Sweeper", () => {
  it("all ten boards have a provable majority; speed bonus decays to zero", () => {
    const groups = new Set<string>();
    for (let round = 1; round <= networkRounds; round++) {
      const model = roundWorld(round);
      const state = initial(round);
      expect(canWin({ A: clues(model, "A"), B: clues(model, "B") }, state, state.remaining)).toBe(true);
      groups.add(Object.values(model.reachable).find(group => group.length === 3)!.join(","));
    }
    expect(groups.size).toBe(10);
    expect([0, 45, 100, 120].map(speedBonus)).toEqual([100, 55, 0, 0]);
  });
  it("computes clues from orthogonal neighbors", () => {
    expect(clues(world, "A")).toEqual([2, 2, 2, 2]);
    expect(clues(world, "B")).toEqual([1, 1, 1, 1]);
  });
  it("preserves facts and marks per perspective and clears selections", () => {
    let s = initial();
    s = apply(s, { type: "mark", node: "S1" });
    s = apply(s, { type: "select", node: "S3" });
    s = apply(s, { type: "switch", perspective: "B" });
    expect(s.selected).toEqual([]);
    expect(s.marks.A.S1).toBe("responds");
    expect(s.marks.B.S1).toBeUndefined();
    s = apply(s, { type: "switch", perspective: "A" });
    expect(s.marks.A.S1).toBe("responds");
  });
  it("keeps the selected set when the active perspective is pressed again", () => {
    let s = apply(initial(), { type: "select", node: "S1" });
    s = apply(s, { type: "switch", perspective: "A" });
    expect(s.selected).toEqual(["S1"]);
  });
  it("undoes the latest mark without undoing a diagnostic", () => {
    let s = apply(initial(), { type: "mark", node: "S1" });
    s = apply(s, { type: "mark", node: "S1" });
    s = apply(s, { type: "probe", node: "S2" });
    s = apply(s, { type: "undo-mark" });
    expect(s.marks.A.S1).toBe("responds");
    expect(s.observations.A.S2).toBe("timeout");
    expect(s.remaining.A).toBe(0);
  });
  it("charges a probe once and keeps results separate", () => {
    let s = apply(initial(), { type: "probe", node: "S1" });
    expect(s.remaining.A).toBe(0);
    expect(s.observations.A.S1).toBe("responds");
    s = apply(s, { type: "probe", node: "S2" });
    expect(s.observations.A.S2).toBeUndefined();
    s = apply(s, { type: "probe", node: "S1" });
    expect(s.remaining.A).toBe(0);
    s = apply(s, { type: "switch", perspective: "B" });
    s = apply(s, { type: "probe", node: "S1" });
    expect(s.observations.B.S1).toBe("timeout");
    expect(world.alive.S1).toBe(true);
  });
  it("reveals failed recipients and disqualifies the highest award", () => {
    let s = initial();
    for (const node of ["S1", "S2", "S3"] as const) s = apply(s, { type: "select", node });
    s = apply(s, { type: "submit" });
    expect(s.status).toBe("playing");
    expect(s.observations.A.S2).toBe("timeout");
    expect(s.failed).toBe(1);
    s = apply(s, { type: "switch", perspective: "B" });
    for (const node of ["S2", "S3", "S4"] as const) s = apply(s, { type: "select", node });
    s = apply(s, { type: "submit" });
    expect(s.status).toBe("won");
    expect(s.stars).toBe(1);
  });
  it("proves the fixture needs one B probe without cross-perspective assumptions", () => {
    const s = initial();
    expect(compatible(clues(world, "B"), s.observations.B)).toHaveLength(2);
    expect(canWin({ A: clues(world, "A"), B: clues(world, "B") }, s, { A: 0, B: 0 })).toBe(false);
    expect(canWin({ A: clues(world, "A"), B: clues(world, "B") }, s, { A: 0, B: 1 })).toBe(true);
    expect(canWin({ A: clues(world, "A"), B: clues(world, "B") }, s, { A: 1, B: 0 })).toBe(false);
    for (const node of ["S1", "S2", "S4", "S5"] as const) {
      for (const result of ["responds", "timeout"] as const) {
        const possibilities = compatible(clues(world, "B"), { ...s.observations.B, [node]: result });
        expect(possibilities).toHaveLength(1);
        expect(Object.values(possibilities[0]).filter(Boolean)).toHaveLength(3);
      }
    }
  });
});
