import { ScoreReceipt } from "./ScoreReceipt";
import { beginAttempt, currentAttempt } from "./score";
import { ArcadeTopbar } from "./ui/ArcadeTopbar";
import { FirstRoundGuide } from "./ui/FirstRoundGuide";
import { useEffect, useState } from "react";
import { apply, clues, initial, neighbors, nodes, newBoard, roundWorld, networkRounds, speedBonus, type Action, type Node, type Perspective, type State } from "./sim/networkSweeper";
import { compatible } from "./sim/networkSolver";
import "./network-sweeper.css";

import { readNetworkProgress, networkKey } from "./networkProgress";

const positions = ["S1", "N1", "S2", "N2", "S3", "N3", "S4", "N4", "S5"];
const networkSteps = [
  {
    title: "Сравни две точки",
    body: "Сравни ответ центрального сервера из A и B. Для отправки записи понадобится точка, из которой доступны три сервера.",
  },
  {
    title: "Найди соседей числа",
    body: "Нажми на любое число. Подсветятся три соседа, к которым относится эта подсказка.",
  },
  {
    title: "Проверь один угол",
    body: "Если числа допускают несколько вариантов, выбери «Проверить» и нажми на угловой сервер.",
  },
  {
    title: "Собери тройку для записи",
    body: "В режиме «Выбрать» нажми на трёх адресатов, учитывая числа и ответы. Если выбран сервер с ×, нажми на него ещё раз, чтобы убрать.",
  },
  {
    title: "Отправь запись",
    body: "В строке записи три адресата. Нажми «Отправить запись» и посмотри, сколько ответов придёт из этой точки.",
  },
];
function networkStep(state: State, focusedClue: number | null) {
  if (state.status === "won") return networkSteps.length;
  if (!state.history.some(a => a.type === "switch")) return 0;
  const observations = state.observations[state.perspective];
  if (state.selected.length === 3 && !state.selected.some(node => observations[node] === "timeout")) return 4;
  if (state.selected.length || Object.keys(observations).length > 1) return 3;
  if (focusedClue !== null || state.mode === "probe") return 2;
  return 1;
}
export function NetworkSweeper({ onHome }: { onHome: () => void }) {
  const [progress, setProgress] = useState(() => {
    const saved = readNetworkProgress();
    return saved.board || saved.actions.length ? saved : { ...saved, board: newBoard() };
  });
  const [state, setState] = useState(() => progress.actions.reduce(apply, initial(progress.round, progress.board)));
  const [now, setNow] = useState(Date.now);
  const [focus, setFocus] = useState<number | null>(null);
  const [review, setReview] = useState(state.status === "won");
  const world = roundWorld(state.round, state.board);
  const label = (node: Node) => (state.board?.labels ?? nodes)[nodes.indexOf(node)];
  const best = progress.best;
  const elapsed = Math.max(0, Math.floor((progress.end ?? now) / 1000) - Math.floor(progress.start / 1000));
  const points = state.stars * 100 + speedBonus(elapsed);
  useEffect(() => {
    if (state.status === "won") return;
    if (currentAttempt("network-sweeper")?.start !== Math.floor(progress.start / 1000) || !progress.actions.length)
      beginAttempt("network-sweeper", progress.start);
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [progress.start, state.status, progress.actions.length]);
  useEffect(() => {
    try { localStorage.setItem(networkKey, JSON.stringify(progress)); } catch { /* Storage is optional. */ }
  }, [progress]);
  function send(action: Action) {
    if (state.status === "won") return;
    const next = apply(state, action);
    const end = next.status === "won" ? Date.now() : null;
    const score = end === null ? 0 : next.stars * 100 + speedBonus(Math.floor(end / 1000) - Math.floor(progress.start / 1000));
    setState(next);
    setProgress({ ...progress, actions: next.history, end, best: Math.max(best, score) });
    if (end !== null) setReview(true);
  }
  function openRound(round: number, prior: number) {
    const start = Date.now();
    beginAttempt("network-sweeper", start);
    const previous = state.board ?? {triple: state.round - 1, labels: [...nodes], side: p, used: [state.round - 1]};
    const board = newBoard(previous);
    setProgress({ board, round, prior, start, actions: [], end: null, best });
    setNow(start);
    setReview(false);
    setFocus(null);
    setState(initial(round, board));
  }
  const reset = () => openRound(state.round, progress.prior);
  const p = state.perspective;
  const numbers = clues(world, p);
  const possible = compatible(numbers, state.observations[p]);
  const cellAction = (node: Node) => {
    setFocus(null);
    send({ type: state.mode === "select" ? "select" : state.mode === "probe" ? "probe" : "mark", node });
  };
  const hint = state.hints === 1 ? "Нажми на число, чтобы увидеть его соседей." : state.hints === 2 ? "Сравни обе точки. Проверка углового сервера поможет различить варианты." : `В этой точке гарантированно отвечают: ${nodes.filter(n => possible.every(w => w[n])).map(label).join(", ") || "пока неизвестно"}. Если их меньше трёх, проверь сервер или смени точку.`;
  return <main className="ns-shell">
    <ArcadeTopbar title="Network Sweeper" progress={`Раунд ${state.round} / ${networkRounds}`} onHome={onHome} />
    <div className="ns-layout">
    <section className="ns-intro"><h1>Найди три отвечающих сервера</h1><p>Число показывает соседей без ответа. Выбери три сервера из одной точки и отправь запись. За звезду — 100 очков. Бонус скорости начинается со 100 очков и уменьшается на одно за секунду.</p></section>
    <section className="ns-field" data-perspective={p}><fieldset className="ns-perspectives" aria-label="Точка наблюдения">{(["A", "B"] as Perspective[]).map(point => <button type="button" key={point} data-point={point} aria-pressed={p === point} onClick={() => { setFocus(null); send({ type: "switch", perspective: point }); }}>Точка {point}</button>)}</fieldset>
    <div className="ns-info"><span role="timer" aria-label="Время раунда">{elapsed} с</span><span>Проверок в точке {p} <b>{state.remaining[p]}</b></span><button type="button" onClick={() => { if (state.hints === 0) setFocus(0); send({ type: "hint" }); }}>Намёк {state.hints ? `${state.hints}/3` : "?"}</button></div>
    <fieldset className="ns-board" aria-label={`Поле из точки ${p}`}>
      {positions.map(cell => {
        if (cell.startsWith("N")) {
          const index = Number(cell.slice(1)) - 1;
          return <button type="button" key={cell} className={`ns-clue ${focus === index ? "is-focus" : ""} ${focus !== null && focus !== index ? "is-dim" : ""}`} aria-label={`Подсказка ${cell}: ${numbers[index]} не отвечают среди соседей`} onClick={() => setFocus(focus === index ? null : index)}><span>{cell}</span><strong>{numbers[index]}</strong><small className="ns-count" aria-hidden="true">{neighbors[index].map((node, i) => <i key={node} data-missing={i < numbers[index]} />)}</small></button>;
        }
        const node = cell as Node, observation = state.observations[p][node], mark = state.marks[p][node], selected = state.selected.indexOf(node);
        const detail = observation === "responds" ? "подтверждено: отвечает" : observation === "timeout" ? "подтверждено: нет ответа" : mark === "responds" ? "предположение: отвечает" : mark === "unreachable" ? "предположение: нет ответа" : "неизвестно";
        return <button type="button" key={node} className={`ns-node ${observation ?? ""} ${selected >= 0 ? "is-selected" : ""} ${focus !== null && neighbors[focus].includes(node) ? "is-neighbor" : ""} ${focus !== null && !neighbors[focus].includes(node) ? "is-dim" : ""}`} aria-label={`${label(node)}, ${detail}${selected >= 0 ? `, выбран ${selected + 1}` : ""}`} onClick={() => cellAction(node)}><span className="ns-lamp" aria-hidden="true">{observation === "responds" ? "✓" : observation === "timeout" ? "×" : "?"}</span><strong>{label(node)}</strong><small>{observation ? (observation === "responds" ? "ответил" : "нет ответа") : mark ? `⚑ ${mark === "responds" ? "ответит" : "не ответит"}` : "неизвестно"}</small>{selected >= 0 && <i>{selected + 1}</i>}</button>;
      })}
    </fieldset>
    </section><aside className="ns-tools"><h2>Команда записи</h2>
    <FirstRoundGuide
      game="network-sweeper"
      steps={networkSteps}
      step={networkStep(state, focus)}
      eligible={state.round === 1 && (best === 0 || state.status === "won")}
    />
    <p className="ns-message" role="status" data-opening={state.history.length === 0}>{state.history.at(-1)?.type === "hint" ? hint : state.message.replace(/S[1-5]/g, n => label(n as Node))}</p>
    <fieldset className="ns-modes" aria-label="Режим действия">{([["probe", "◉ Проверить"], ["mark", "⚑ Отметить"], ["select", "✓ Выбрать"]] as const).map(([mode, label]) => <button type="button" key={mode} data-mode={mode} aria-pressed={state.mode === mode} onClick={() => send({ type: "mode", mode })}>{label}</button>)}</fieldset>
    <div className="ns-selection">{state.mode === "mark" ? <button type="button" onClick={() => send({ type: "undo-mark" })}>Отменить отметку</button> : <span>Выбрано {state.selected.length}/3</span>}<button type="button" onClick={() => send({ type: "clear" })}>Очистить</button></div>
    <ol className="ns-slots" aria-label="Серверы для записи">{[0, 1, 2].map(i => <li key={i} data-filled={Boolean(state.selected[i])}>{state.selected[i] ? label(state.selected[i]) : "—"}</li>)}</ol>
    <button type="button" className="ns-submit" disabled={state.selected.length !== 3} onClick={() => send({ type: "submit" })}>Отправить запись {state.selected.length !== 3 && `· выбери ещё ${3 - state.selected.length}`}</button>
    <div className="ns-bottom"><button type="button" onClick={reset}>Начать заново</button><span>Лучший результат {best ? best + " очк." : "—"}</span></div>
    </aside></div>
    {state.status === "won" && review && <div className="ns-overlay"><section className="ns-review arcade-result-sheet" role="dialog" aria-modal="true" aria-labelledby="ns-result"><button className="ns-close" type="button" onClick={() => setReview(false)} aria-label="Закрыть разбор">×</button><h2 id="ns-result">Три ответа получены</h2><ScoreReceipt game="network-sweeper" round={state.round} points={points} time={progress.end ?? undefined} /><p>За решение {state.stars * 100} · за скорость {speedBonus(elapsed)} · сумма за {state.round} из {networkRounds} раундов: {progress.prior + points}</p><p className="ns-stars">{"★".repeat(state.stars)}{"☆".repeat(3 - state.stars)} <span>· проверок {state.probes}</span></p><div className="ns-groups">{(["A","B"] as const).map(point => <div key={point}><b>Точка {point}</b><strong>{world.reachable[point].map(label).join(" · ")}</strong><span>{world.reachable[point].length} ответа</span></div>)}</div><h3>Что произошло?</h3><p>Из точки {p} ответили три сервера. Из другой точки доступны два. Все пять работают, но связь между группами разделена.</p><p>Большинство необходимо многим протоколам записи. Одной доступности большинства недостаточно, чтобы доказать согласованность.</p><button type="button" className="ns-submit" onClick={() => state.round < networkRounds ? openRound(state.round + 1, progress.prior + points) : openRound(1, 0)}>{state.round < networkRounds ? "Следующий раунд" : "Начать новую серию"}</button><button type="button" onClick={reset}>Переиграть</button><button type="button" className="ns-link" onClick={onHome}>В игровой зал</button></section></div>}
    {state.status === "won" && !review && <button type="button" className="ns-review-button" onClick={() => setReview(true)}>Открыть разбор</button>}
  </main>;
}
