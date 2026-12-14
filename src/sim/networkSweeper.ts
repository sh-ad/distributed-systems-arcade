export const nodes = ["S1", "S2", "S3", "S4", "S5"] as const;
export type Node = typeof nodes[number];
export type Perspective = "A" | "B";
export type Observation = "responds" | "timeout";
export type Mark = "responds" | "unreachable";
export type Mode = "mark" | "probe" | "select";
export const neighbors: Node[][] = [["S1", "S2", "S3"], ["S1", "S3", "S4"], ["S2", "S3", "S5"], ["S3", "S4", "S5"]];
// Each round has a different majority among the ten triples of five servers.
const majorities: Node[][] = [
  ["S2","S3","S4"], ["S1","S2","S5"], ["S1","S3","S4"], ["S2","S4","S5"],
  ["S1","S2","S3"], ["S3","S4","S5"], ["S1","S4","S5"], ["S2","S3","S5"],
  ["S1","S2","S4"], ["S1","S3","S5"],
];
export const networkRounds = majorities.length;
export type Board = { triple: number; side: Perspective; labels: Node[]; used: number[] };
export function newBoard(previous?: Board): Board {
  const pick = (length: number) => crypto.getRandomValues(new Uint32Array(1))[0] % length;
  const used = previous && previous.used.length < networkRounds ? previous.used : [];
  const available = majorities.map((_, i) => i).filter(i => !used.includes(i) && i !== previous?.triple);
  const triple = available[pick(available.length)];
  const labels = [...nodes];
  const answer = (index: number, names: Node[]) => majorities[index].map(n => names[nodes.indexOf(n)]).sort().join();
  for (let i = labels.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [labels[i], labels[j]] = [labels[j], labels[i]];
  }
  if (previous && answer(triple, labels) === answer(previous.triple, previous.labels)) {
    const inside = nodes.indexOf(majorities[triple][0]);
    const outside = nodes.findIndex(n => !majorities[triple].includes(n));
    [labels[inside], labels[outside]] = [labels[outside], labels[inside]];
  }
  return { triple, labels, side: pick(2) ? "A" : "B", used: [...used, triple] };
}
export function roundWorld(round: number, board?: Board) {
  const triple = majorities[board?.triple ?? round - 1];
  const pair = nodes.filter(node => !triple.includes(node));
  return {
    alive: { S1: true, S2: true, S3: true, S4: true, S5: true },
    reachable: (board ? board.side === "B" : round % 2) ? { A: pair, B: triple } : { A: triple, B: pair },
  };
}
export const world = roundWorld(1);
export function speedBonus(seconds: number) {
  return Math.max(0, 100 - Math.max(0, seconds));
}
export function clues(model: typeof world, perspective: Perspective): number[] {
  return neighbors.map(group => group.filter(node => !model.reachable[perspective].includes(node)).length);
}
type Facts = Record<Perspective, Partial<Record<Node, Observation>>>;
export type Action =
  | { type: "switch"; perspective: Perspective }
  | { type: "mode"; mode: Mode }
  | { type: "mark" | "probe" | "select"; node: Node }
  | { type: "clear" | "submit" | "hint" | "undo-mark" };
export type State = {
  board?: Board; round: number; perspective: Perspective; mode: Mode; marks: Record<Perspective, Partial<Record<Node, Mark>>>;
  observations: Facts; remaining: Record<Perspective, number>; selected: Node[];
  markUndo: Record<Perspective, { node: Node; value?: Mark }[]>;
  failed: number; probes: number; hints: number; status: "playing" | "won";
  stars: number; message: string; history: Action[];
};
export function initial(round = 1, board?: Board): State {
  const model = roundWorld(round, board);
  return { board, round, perspective: "A", mode: "select", marks: { A: {}, B: {} },
    observations: { A: { S3: model.reachable.A.includes("S3") ? "responds" : "timeout" }, B: { S3: model.reachable.B.includes("S3") ? "responds" : "timeout" } },
    remaining: { A: 1, B: 1 }, selected: [], markUndo: { A: [], B: [] }, failed: 0, probes: 0, hints: 0,
    status: "playing", stars: 0, message: "Нажми на число, чтобы увидеть соседей.", history: [] };
}
export function apply(state: State, action: Action): State {
  if (state.status === "won") return state;
  const s = structuredClone(state);
  const p = s.perspective;
  const world = roundWorld(s.round, s.board);
  if (action.type === "switch" && action.perspective !== p) { s.perspective = action.perspective; s.selected = []; s.message = "Выбор очищен. Наблюдения и отметки сохранены."; }
  else if (action.type === "mode") { s.mode = action.mode; }
  else if (action.type === "mark") {
    const mark = s.marks[p][action.node];
    s.markUndo[p].push({ node: action.node, value: mark });
    if (!mark) s.marks[p][action.node] = "responds";
    else if (mark === "responds") s.marks[p][action.node] = "unreachable";
    else delete s.marks[p][action.node];
  } else if (action.type === "probe") {
    if (s.observations[p][action.node]) s.message = "Этот результат уже известен.";
    else if (!s.remaining[p]) s.message = "Диагностики закончились. Используй числа или переиграй.";
    else {
      s.remaining[p]--; s.probes++;
      s.observations[p][action.node] = world.reachable[p].includes(action.node) ? "responds" : "timeout";
      s.message = `${action.node}: ${s.observations[p][action.node] === "responds" ? "ответил" : "не ответил в срок"}.`;
    }
  } else if (action.type === "select") {
    if (s.selected.includes(action.node)) s.selected = s.selected.filter(node => node !== action.node);
    else if (s.selected.length < 3) s.selected.push(action.node);
    else s.message = "Сначала убери один из трёх выбранных серверов.";
  } else if (action.type === "undo-mark") {
    const previous = s.markUndo[p].pop();
    if (previous?.value) s.marks[p][previous.node] = previous.value;
    else if (previous) delete s.marks[p][previous.node];
  } else if (action.type === "clear") s.selected = [];
  else if (action.type === "hint") s.hints = Math.min(3, s.hints + 1);
  else if (action.type === "submit" && s.selected.length === 3) {
    const missing = s.selected.filter(node => !world.reachable[p].includes(node));
    for (const node of s.selected) s.observations[p][node] = missing.includes(node) ? "timeout" : "responds";
    if (missing.length) {
      s.failed++;
      s.message = `Получено ответов: ${3 - missing.length} из 3. Не ответили: ${missing.join(", ")}. Подтверждение большинства не получено.`;
    } else {
      s.status = "won";
      s.stars = s.failed || s.hints >= 3 ? 1 : s.probes <= 1 && s.hints < 2 ? 3 : 2;
      s.message = "Три сервера ответили в срок.";
    }
  }
  s.history.push(action);
  return s;
}
