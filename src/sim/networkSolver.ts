import { nodes, neighbors, type Node, type Observation, type Perspective, type State } from "./networkSweeper";

type Assignment = Record<Node, boolean>;
export function compatible(numbers: number[], observations: Partial<Record<Node, Observation>>): Assignment[] {
  const result: Assignment[] = [];
  for (let mask = 0; mask < 1 << nodes.length; mask++) {
    const assignment = Object.fromEntries(nodes.map((node, index) => [node, !!(mask & (1 << index))])) as Assignment;
    if (!neighbors.every((group, index) => group.filter(node => !assignment[node]).length === numbers[index])) continue;
    if (!nodes.every(node => !observations[node] || assignment[node] === (observations[node] === "responds"))) continue;
    result.push(assignment);
  }
  return result;
}
export function canWin(numbers: Record<Perspective, number[]>, state: State, budget: Record<Perspective, number>): boolean {
  const possibilities = { A: compatible(numbers.A, state.observations.A), B: compatible(numbers.B, state.observations.B) };
  function search(sets: Record<Perspective, Assignment[]>, left: Record<Perspective, number>): boolean {
    for (const p of ["A", "B"] as const) {
      if (nodes.filter(node => sets[p].every(w => w[node])).length >= 3) return true;
    }
    for (const p of ["A", "B"] as const) {
      if (!left[p]) continue;
      for (const node of nodes) {
        const yes = sets[p].filter(w => w[node]);
        const no = sets[p].filter(w => !w[node]);
        if (!yes.length || !no.length) continue;
        const next = { ...left, [p]: left[p] - 1 };
        if (search({ ...sets, [p]: yes }, next) && search({ ...sets, [p]: no }, next)) return true;
      }
    }
    return false;
  }
  return search(possibilities, budget);
}
