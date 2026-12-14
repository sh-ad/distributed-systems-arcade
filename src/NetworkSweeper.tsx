import { ScoreReceipt } from "./ScoreReceipt";
import { beginAttempt, currentAttempt } from "./score";
import { ArcadeTopbar } from "./ui/ArcadeTopbar";
import { FirstRoundGuide } from "./ui/FirstRoundGuide";
import { useEffect, useState } from "react";
import { apply, clues, initial, neighbors, nodes, world, type Action, type Node, type Perspective, type State } from "./sim/networkSweeper";
import { compatible } from "./sim/networkSolver";
import "./network-sweeper.css";

import { readNetworkProgress, networkKey } from "./networkProgress";

const positions = ["S1", "N1", "S2", "N2", "S3", "N3", "S4", "N4", "S5"];
const networkSteps = [
  {
    title: "Сравни две точки",
    body: "В точке A сервер S3 не ответил. Переключись на «Точка B» и посмотри, что покажет тот же сервер.",
  },
  {
    title: "Найди соседей числа",
    body: "Из B сервер S3 отвечает. Нажми на любое число. Подсветятся три соседа, к которым относится эта подсказка.",
  },
  {
    title: "Проверь один угол",
    body: "В точке B среди трёх соседей каждого числа один молчит. Выбери «Проверить» и нажми на угловой сервер.",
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
  if (state.perspective === "A") return 0;
  const observations = state.observations.B;
  if (state.selected.length === 3 && !state.selected.some(node => observations[node] === "timeout")) return 4;
  if (state.selected.length || Object.keys(observations).length > 1) return 3;
  if (focusedClue !== null || state.mode === "probe") return 2;
  return 1;
}
function restored() {
  try { return readNetworkProgress().actions.reduce(apply, initial()); } catch { return initial(); }
}
export function NetworkSweeper({ onHome }: { onHome: () => void }) {
  const [state, setState] = useState(restored);
  useState(() => { if (!state.history.length || (!currentAttempt("network-sweeper") && state.status !== "won")) beginAttempt("network-sweeper"); });
  const [focus, setFocus] = useState<number | null>(null);
  const [best, setBest] = useState(() => readNetworkProgress().best);
  const [review, setReview] = useState(false);
  useEffect(() => {
    const score = state.status === "won" ? Math.max(best, state.stars) : best;
    try { localStorage.setItem(networkKey, JSON.stringify({ version: 1, actions: state.history, best: score })); } catch { /* Storage is optional. */ }
    if (score !== best) setBest(score);
    if (state.status === "won") setReview(true);
  }, [state, best]);
  const send = (action: Action) => setState(s => apply(s, action));
  const reset = () => { beginAttempt("network-sweeper"); setReview(false); setFocus(null); setState(initial()); };
  const p = state.perspective;
  const numbers = clues(world, p);
  const possible = compatible(numbers, state.observations[p]);
  const cellAction = (node: Node) => {
    setFocus(null);
    send({ type: state.mode === "select" ? "select" : state.mode === "probe" ? "probe" : "mark", node });
  };
  const hint = state.hints === 1 ? "Нажми на число и посмотри на его соседей. Центральный сервер уже известен." : state.hints === 2 ? "Сравни число доступных серверов в A и B. В B один запрос к угловому серверу различит варианты." : state.hints >= 3 ? (p === "A" ? "Переключись в B. Там у центрального сервера есть ответ." : possible.length > 1 ? "В B проверь любой угловой сервер, затем используй соседние числа." : `В этой точке гарантированно отвечают: ${nodes.filter(n => possible.every(w => w[n])).join(", ") || "меньше трёх серверов"}.`) : "";
  return <main className="ns-shell">
    <ArcadeTopbar title="Network Sweeper" progress="Миссия 1 / 1" onHome={onHome} />
    <div className="ns-layout">
    <section className="ns-intro"><h1>Найди три отвечающих сервера</h1><p>Число показывает соседей без ответа. Выбери три сервера из одной точки и отправь запись.</p></section>
    <section className="ns-field" data-perspective={p}><fieldset className="ns-perspectives" aria-label="Точка наблюдения">{(["A", "B"] as Perspective[]).map(point => <button type="button" key={point} data-point={point} aria-pressed={p === point} onClick={() => { setFocus(null); send({ type: "switch", perspective: point }); }}>Точка {point}</button>)}</fieldset>
    <div className="ns-info"><span>Проверок в точке {p} <b>{state.remaining[p]}</b></span><button type="button" onClick={() => { if (state.hints === 0) setFocus(0); send({ type: "hint" }); }}>Намёк {state.hints ? `${state.hints}/3` : "?"}</button></div>
    <fieldset className="ns-board" aria-label={`Поле из точки ${p}`}>
      {positions.map(cell => {
        if (cell.startsWith("N")) {
          const index = Number(cell.slice(1)) - 1;
          return <button type="button" key={cell} className={`ns-clue ${focus === index ? "is-focus" : ""} ${focus !== null && focus !== index ? "is-dim" : ""}`} aria-label={`Подсказка ${cell}: ${numbers[index]} не отвечают среди соседей`} onClick={() => setFocus(focus === index ? null : index)}><span>{cell}</span><strong>{numbers[index]}</strong><small className="ns-count" aria-hidden="true">{neighbors[index].map((node, i) => <i key={node} data-missing={i < numbers[index]} />)}</small></button>;
        }
        const node = cell as Node, observation = state.observations[p][node], mark = state.marks[p][node], selected = state.selected.indexOf(node);
        const detail = observation === "responds" ? "подтверждено: отвечает" : observation === "timeout" ? "подтверждено: нет ответа" : mark === "responds" ? "предположение: отвечает" : mark === "unreachable" ? "предположение: нет ответа" : "неизвестно";
        return <button type="button" key={node} className={`ns-node ${observation ?? ""} ${selected >= 0 ? "is-selected" : ""} ${focus !== null && neighbors[focus].includes(node) ? "is-neighbor" : ""} ${focus !== null && !neighbors[focus].includes(node) ? "is-dim" : ""}`} aria-label={`${node}, ${detail}${selected >= 0 ? `, выбран ${selected + 1}` : ""}`} onClick={() => cellAction(node)}><span className="ns-lamp" aria-hidden="true">{observation === "responds" ? "✓" : observation === "timeout" ? "×" : "?"}</span><strong>{node}</strong><small>{observation ? (observation === "responds" ? "ответил" : "нет ответа") : mark ? `⚑ ${mark === "responds" ? "ответит" : "не ответит"}` : "неизвестно"}</small>{selected >= 0 && <i>{selected + 1}</i>}</button>;
      })}
    </fieldset>
    </section><aside className="ns-tools"><h2>Команда записи</h2>
    <FirstRoundGuide
      game="network-sweeper"
      steps={networkSteps}
      step={networkStep(state, focus)}
      eligible={best === 0 || state.status === "won"}
    />
    <p className="ns-message" role="status" data-opening={state.history.length === 0}>{state.history.at(-1)?.type === "hint" ? hint : state.message}</p>
    <fieldset className="ns-modes" aria-label="Режим действия">{([["probe", "◉ Проверить"], ["mark", "⚑ Отметить"], ["select", "✓ Выбрать"]] as const).map(([mode, label]) => <button type="button" key={mode} data-mode={mode} aria-pressed={state.mode === mode} onClick={() => send({ type: "mode", mode })}>{label}</button>)}</fieldset>
    <div className="ns-selection">{state.mode === "mark" ? <button type="button" onClick={() => send({ type: "undo-mark" })}>Отменить отметку</button> : <span>Выбрано {state.selected.length}/3</span>}<button type="button" onClick={() => send({ type: "clear" })}>Очистить</button></div>
    <ol className="ns-slots" aria-label="Серверы для записи">{[0, 1, 2].map(i => <li key={i} data-filled={Boolean(state.selected[i])}>{state.selected[i] ?? "—"}</li>)}</ol>
    <button type="button" className="ns-submit" disabled={state.selected.length !== 3} onClick={() => send({ type: "submit" })}>Отправить запись {state.selected.length !== 3 && `· выбери ещё ${3 - state.selected.length}`}</button>
    <div className="ns-bottom"><button type="button" onClick={reset}>Начать заново</button><span>Лучший результат {best ? "★".repeat(best) : "—"}</span></div>
    </aside></div>
    {state.status === "won" && review && <div className="ns-overlay"><section className="ns-review arcade-result-sheet" role="dialog" aria-modal="true" aria-labelledby="ns-result"><button className="ns-close" type="button" onClick={() => setReview(false)} aria-label="Закрыть разбор">×</button><h2 id="ns-result">Три ответа получены</h2><ScoreReceipt game="network-sweeper" points={state.stars * 100} /><p className="ns-stars">{"★".repeat(state.stars)}{"☆".repeat(3 - state.stars)} <span>· проверок {state.probes}</span></p><div className="ns-groups"><div><b>Точка A</b><strong>S1 · S5</strong><span>2 ответа</span></div><div><b>Точка B</b><strong>S2 · S3 · S4</strong><span>3 ответа</span></div></div><h3>Как найти тройку</h3><p>В B центральный сервер отвечает. Каждое число указывает, что один из двух соседних угловых серверов не отвечает. Проверка любого угла позволяет вывести остальные.</p><h3>Что произошло?</h3><p>S3 не ответил из A, но ответил из B. Все пять серверов работают, связь между двумя группами разделена. Это сетевое разделение (network partition).</p><p>Большинство необходимо многим протоколам записи. Одной доступности большинства недостаточно, чтобы доказать согласованность.</p><button type="button" className="ns-submit" onClick={reset}>Переиграть</button><button type="button" className="ns-link" onClick={onHome}>В игровой зал</button></section></div>}
    {state.status === "won" && !review && <button type="button" className="ns-review-button" onClick={() => setReview(true)}>Открыть разбор</button>}
  </main>;
}
