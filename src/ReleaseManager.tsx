import { nextScenarioSeed } from "./attemptSeed";
import { ScoreReceipt } from "./ScoreReceipt";
import { beginAttempt, currentAttempt } from "./score";
import { ArcadeTopbar } from "./ui/ArcadeTopbar";
import { FirstRoundGuide } from "./ui/FirstRoundGuide";
import { useEffect, useState } from "react";
import {
	campaign,
	choices,
	goals,
	releaseScenario,
	labels,
	play,
	replay,
	releaseLevels,
	releaseServers,
	releaseSignals,
	type Exchange,
	type Field,
	type Level,
	type Side,
	type State,
} from "./sim/releaseManager";
import { campaignScore, readRelease, releaseScore, saveRelease, type Run } from "./releaseProgress";
import "./release-manager.css";
const actionLabel = (key: string) => key.startsWith("offset-") ? "Начать с записи " + key.slice(7) : labels[key];
const names = {
	forward: "Прямая совместимость",
	backward: "Обратная совместимость",
	data: "Сохранность данных",
};
const firstReleaseSteps = [
	{
		title: "Добавь необязательное поле",
		body: "Нажми «Добавить email». В контракте появится поле без звёздочки, а запросы v1 пройдут.",
	},
	{
		title: "Выпусти клиент v2",
		body: "Сервер уже принимает email. Выбери «Выпустить клиент v2» и посмотри, у кого из клиентов поменялась версия.",
	},
	{
		title: "Дождись обновления клиентов",
		body: "За такт обновляется один клиент. Нажимай «Подождать такт», пока у всех трёх имён не появится v2.",
	},
	{
		title: "Сделай email обязательным",
		body: "Все три клиента отправляют email. Нажми «Требовать email» и проверь, принят ли релиз.",
	},
];
function firstReleaseStep(state: State) {
	if (state.status === "won") return firstReleaseSteps.length;
	if (!state.schema.request.email) return 0;
	if (!state.published) return 1;
	if (state.users.some((user) => user.version === 1)) return 2;
	return 3;
}
function description(f: Field) {
	return [
		f.values?.join(" | ") ?? f.type,
		f.fallback ? " = " + f.fallback : "",
	].join("");
}
function Diff({ s, side }: { s: State; side: Side }) {
	const before = s.previous[side],
		after = s.schema[side];
	return (
		<div className="rm-diff">
			<div className="rm-colheads">
				<span>До изменения</span>
				<span>Текущая версия</span>
			</div>
			{Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).map(
				(k) => {
					const a = before[k],
						b = after[k];
					function cell(f: Field | undefined, style: string, mark: string) {
						return f ? (
							<div
								className={
									"rm-token " + style + (f.required ? " solid" : " dotted")
								}
							>
								<b>
									{mark}
									{k}
									{f.required ? " *" : ""}
								</b>
								<small>{description(f)}</small>
							</div>
						) : (
							<span className="rm-empty">—</span>
						);
					}
					return (
						<div className="rm-pair" key={k}>
							{cell(a, !b ? "rm-removed" : "", !b ? "− " : "")}
							{cell(
								b,
								!a
									? "rm-added"
									: JSON.stringify(a) !== JSON.stringify(b)
										? "rm-changed"
										: "",
								!a ? "+ " : JSON.stringify(a) !== JSON.stringify(b) ? "Δ " : "",
							)}
						</div>
					);
				},
			)}
		</div>
	);
}
function ReleaseClock({ remaining, caption, urgent }: { remaining: number; caption: string; urgent: boolean }) {
	return (
		<div className="rm-time" data-urgent={urgent}>
			<b data-testid="rm-timer" role="timer" aria-label={caption}>{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}</b>
			<span>{caption}</span>
		</div>
	);
}
function Packet({ x }: { x: Exchange }) {
	return (
		<div className="rm-json">
			<div>
				<b>Запрос →</b>
				<pre>{JSON.stringify(x.request, null, 2)}</pre>
			</div>
			<div>
				<b>← Ответ</b>
				<pre>
					{x.response ? JSON.stringify(x.response, null, 2) : "Запрос отклонён"}
				</pre>
			</div>
			{x.row && (
				<details>
					<summary>Запись в хранилище</summary>
					<pre>{JSON.stringify(x.row, null, 2)}</pre>
				</details>
			)}
		</div>
	);
}
function Flow({ s, x }: { s: State; x?: Exchange }) {
	const preview = s.turn === 0;
	return (
		<div className="rm-flow" data-preview={preview}>
			<div className="rm-fleet">
				<div className="rm-label">Клиенты</div>
				{s.users.map((u) => (
					<div
						className={"rm-device " + (u.name === x?.user ? "selected" : "")}
						key={u.name}
					>
						<i aria-hidden="true" />
						<span>
							{u.name}
							{u.locked ? " · фикс." : ""}
						</span>
						<b>v{u.version}</b>
					</div>
				))}
			</div>
			<div className="rm-lines" key={s.turn + "-" + x?.user + "-" + x?.backend}>
				<div className="rm-track">
					<span>Запрос →</span>
					{x && !preview && <i className="rm-flight" role="img" aria-label={x.issue?.side === "request" ? "Запрос отклонён" : "Запрос передан"}>{x.issue?.side === "request" ? "×" : "▸"}</i>}
				</div>
				<div className="rm-track reverse">
					<span>← Ответ</span>
					{x?.response && !preview && <i className="rm-flight" role="img" aria-label={x.issue?.side === "response" ? "Ответ отклонён" : "Ответ передан"}>{x.issue?.side === "response" ? "×" : "◂"}</i>}
				</div>
			</div>
			<div className="rm-fleet">
				<div className="rm-label">Серверы</div>
				{releaseServers(s).map(
					(node) => (
						<div
							key={node}
							className={"rm-server " + (node === x?.backend ? "selected" : "")}
						>
							<i aria-hidden="true" />
							<span>Узел {node}</span>
							<b>v{s.backends[node].version}</b>
						</div>
					),
				)}
			</div>
		</div>
	);
}
export function ReleaseManager({
	level,
	seed,
	onHome,
	onNext,
	resume = false,
}: {
	level: Level;
	seed: number;
	onHome: () => void;
	onNext: (level: Level, seed: number) => void;
	resume?: boolean;
}) {
	const [progress, setProgress] = useState(readRelease);
	const [practice, setPractice] = useState(Boolean(resume && progress.last?.seed === seed && progress.last?.practice));
	const [firstRelease] = useState(() => !progress.bests[1]);
	const [attempt, setAttempt] = useState(() => {
		const last = progress.last;
		if (resume && last?.level === level && last.seed === seed) {
			return { state: replay(level, seed, last.log, last.handoff), deadline: last.deadline, finishedAt: last.finishedAt };
		}
		return { state: releaseScenario(level, seed), deadline: null as number | null, finishedAt: null as number | null };
	});
	const { state: s, deadline, finishedAt } = attempt;
	useState(() => {
		if (!resume || (!currentAttempt("release-manager") && s.status === "playing")) beginAttempt("release-manager");
	});
	const [now, setNow] = useState(Date.now);
	const [index, pick] = useState(() => Math.max(0, s.exchanges.findIndex((entry) => entry.issue)));
	const [side, tab] = useState<Side>(s.incident?.side ?? "request");
	const [inspecting, inspect] = useState(!!s.incident);
	const c = campaign[level];
	const ready = c.timeLimitSeconds !== null && deadline === null;
	const timedOut = deadline !== null && (finishedAt ?? now) >= deadline;
	const status = timedOut ? "timeout" : s.status;
	const remaining = deadline === null ? c.timeLimitSeconds : Math.max(0, Math.ceil((deadline - (finishedAt ?? now)) / 1000));
	const options = choices(s);
	const signals = releaseSignals(s);
	const x = s.exchanges[index] ?? s.exchanges[0];
	const broken = s.exchanges.find((e) => e.issue);
	const preview = s.turn === 0 ? play(s, "wait").exchanges[0] : undefined;
	const packet = x ?? preview;
	const position = releaseLevels.indexOf(level);
	const nextLevel = releaseLevels[position + 1];
	const previousSeconds = position > 0 ? campaign[releaseLevels[position - 1]].timeLimitSeconds : null;
	const wonCount = Object.keys(progress.bests).length;
	const points = campaignScore(progress);

	useEffect(() => {
		const run: Run = { level, seed, handoff: !!s.handoff, practice, log: s.log, deadline, finishedAt };
		setProgress(saveRelease(s, run));
	}, [s, level, seed, deadline, finishedAt, practice]);

	useEffect(() => {
		if (deadline === null || finishedAt !== null) return;
		// Background tabs may throttle timers. Always read the same wall-clock deadline.
		function synchronize() {
			const time = Date.now();
			setNow(time);
			if (deadline !== null && time >= deadline) {
				setAttempt((current) =>
					current.deadline === deadline && current.finishedAt === null
						? { ...current, finishedAt: deadline } : current,
				);
			}
		}
		synchronize();
		const clock = window.setInterval(synchronize, 250);
		document.addEventListener("visibilitychange", synchronize);
		window.addEventListener("pageshow", synchronize);
		return () => {
			window.clearInterval(clock);
			document.removeEventListener("visibilitychange", synchronize);
			window.removeEventListener("pageshow", synchronize);
		};
	}, [deadline, finishedAt]);

	function beforeDeadline(time: number) {
		if (deadline === null || time < deadline) return true;
		setNow(time);
		setAttempt({ state: s, deadline, finishedAt: deadline });
		return false;
	}
	function show(next: State, time: number, end: number | null = deadline) {
		const bad = next.exchanges.findIndex((entry) => entry.issue);
		setNow(time);
		setAttempt({ state: next, deadline: end, finishedAt: next.status === "playing" ? null : time });
		pick(Math.max(0, bad));
		inspect(bad >= 0);
		if (next.incident) tab(next.incident.side);
	}
	function act(k: string) {
		const time = Date.now();
		if (ready || status !== "playing" || !beforeDeadline(time)) return;
		const next = play(s, k);
		show(next, time);
		if (!next.incident && JSON.stringify(next.schema.response) !== JSON.stringify(s.schema.response))
			tab("response");
		else if (!next.incident && JSON.stringify(next.schema.request) !== JSON.stringify(s.schema.request))
			tab("request");
	}
	function branch(n: number) {
		const time = Date.now();
		if (ready || status === "won" || timedOut || !beforeDeadline(time)) return;
		setPractice(true);
		show(replay(level, seed, s.log.slice(0, n), !!s.handoff), time);
	}
	function restart() {
		onNext(level, nextScenarioSeed("release-manager", level));
	}
	function begin() {
		if (!ready || c.timeLimitSeconds === null) return;
		const time = Date.now();
		beginAttempt("release-manager", time);
		show(s, time, time + c.timeLimitSeconds * 1000);
	}
	return (
		<main className="rm" data-testid="release-play" data-level={level} data-brief={ready}>
			<ArcadeTopbar
				title="Release Manager"
				onHome={onHome}
				progress={`Релиз ${level} / ${releaseLevels.length}`}
				action={remaining !== null && (
					<ReleaseClock remaining={remaining} urgent={!ready && remaining <= 15 && status === "playing"}
						caption={ready ? "Лимит времени" : finishedAt === null || timedOut ? "До дедлайна" : "На финише"} />
				)}
			/>
			<div className="rm-wrap">
				<header className="rm-title">
					<div>
						<code className="rm-path">{c.path}</code>
						<h1>{c.title}</h1>
						<p>{c.goal}</p>
					</div>
					<div className="rm-count">
						<b>{String(c.limit - s.turn).padStart(2, "0")}</b>
						<span>ходов осталось</span>
						<div className="rm-budget" aria-hidden="true">{Array.from({ length: c.limit }, (_, i) => <i key={i} data-available={i < c.limit - s.turn} />)}</div>
					</div>
				</header>
				<div className="rm-board">
					<section className="rm-lab">
						<header className="rm-head">
							<h2>Поток сообщений</h2>
							<code>Такт {String(s.turn).padStart(2, "0")}</code>
						</header>
						<Flow s={s} x={packet} />
						{s.handoff && <p>Предыдущая смена: {s.handoff.prepared.map(actionLabel).join(" → ")}.</p>}
						{signals.length > 0 && (
							<dl className="rm-signals" aria-label="Состояние релиза">
								{signals.map((signal) => (
									<div key={signal.label}><dt>{signal.label}</dt><dd>{signal.value}</dd></div>
								))}
							</dl>
						)}
						<div className="rm-packets">
							<span>
								{s.turn ? "Пакет" : "Первый запрос"}{" "}
								{preview && <strong>{preview.user} → узел {preview.backend}</strong>}
								{s.turn > 0 && (
									<select
										aria-label="Выбрать пакет"
										value={index}
										onChange={(e) => {
											pick(+e.target.value);
											inspect(true);
										}}
									>
										{s.exchanges.map((m, i) => (
											<option key={JSON.stringify([m.user, m.backend, m.request.id, i])} value={i}>
												{m.user} v{m.version} → {m.backend} v{m.serverVersion} · {m.request.id ?? `Пакет ${i + 1}`}
												{m.issue ? " · ошибка" : ""}
											</option>
										))}
									</select>
								)}
							</span>
							<button
								type="button"
								aria-expanded={inspecting}
								onClick={() => inspect(!inspecting)}
							>
								{inspecting ? "Скрыть JSON" : "Открыть JSON"}
							</button>
						</div>
						{inspecting && packet && <Packet x={packet} />}
					</section>
					<section className="rm-command">
						<header className="rm-head">
							<h2>{ready ? "Перед стартом" : status === "playing" ? "Ваш ход" : "Итог релиза"}</h2>
							<code>
								{status === "playing"
									? "1 действие = 1 такт"
									: "Такт " + s.turn}
							</code>
						</header>
						<FirstRoundGuide
							game="release-manager"
							steps={firstReleaseSteps}
							step={firstReleaseStep(s)}
							eligible={!s.handoff?.pending && level === 1 && firstRelease && (s.status === "playing" || s.status === "won")}
						/>
						{ready ? (
							<div className="rm-brief">
								<p>{c.intro}</p>
								<dl className="rm-brief-facts">
									<div><dt>Окно релиза</dt><dd>{c.timeLimitSeconds} с</dd></div>
									<div><dt>Запас ходов</dt><dd>{c.limit}</dd></div>
									<div><dt>Норма на 1000 очков</dt><dd>{c.parTurns} ход.</dd></div>
								</dl>
								<p>{previousSeconds !== null && c.timeLimitSeconds !== null && previousSeconds > c.timeLimitSeconds && `В предыдущем релизе было ${previousSeconds} с. `}Отсчёт начнётся по кнопке и продолжится при выходе в зал.</p>
								<button type="button" className="rm-primary" data-testid="rm-begin" onClick={begin}>Начать релиз</button>
							</div>
						) : status === "playing" ? (
							<>
								<p className="rm-hint" data-opening={s.turn === 0}>
									{s.handoff?.pending ? "Предыдущая смена начала релиз. Сверь контрольную точку и выбери первую запись для доставки без пропусков и дублей." : s.log.length
										? actionLabel(s.log.at(-1)!) +
											". Успешных обменов за такт — " +
											s.exchanges.length +
											"."
										: c.intro}
								</p>
								<div className="rm-actions">
									{options.map((id) => (
										<button
											type="button"
											key={id}
											data-action={id}
											onClick={() => act(id)}
										>
											<span>{actionLabel(id)}</span>
											{id === "wait" && <i aria-hidden="true">◷</i>}
										</button>
									))}
								</div>
							</>
						) : (
							<section
								className={"arcade-result-sheet rm-verdict " + status}
								data-testid="release-result"
								data-success={status === "won"}
								data-status={status}
								aria-live="polite"
							>
								<small>
									{status === "incident"
										? names[s.incident!.kind]
										: "Результат"}
								</small>
								<h3>
									{status === "won"
										? "Релиз принят"
										: status === "timeout"
											? "Время вышло"
											: status === "budget"
											? "Ходы закончились"
											: "Пакет остановлен"}
								</h3>
								{status === "timeout" ? (
									<p>Окно релиза закрылось. За эту попытку начислено 0 очков.</p>
								) : broken?.issue ? (
									<>
										<p>
											<b>{broken.user}</b> · клиент v{broken.version} · backend{" "}
											{broken.backend} v{broken.serverVersion}
										</p>
										<p>
											Ход «{actionLabel(s.log.at(-1)!)}». {broken.issue.reason}
										</p>
										<code>
											{broken.issue.side} · {broken.issue.field}
										</code>
										<pre>{JSON.stringify(broken.issue.wire, null, 2)}</pre>
										{(level <= 3 || broken.issue.kind !== "data") && <p>
											{broken.issue.kind === "forward"
												? "Получатель старой версии столкнулся с новым сообщением."
												: broken.issue.kind === "backward"
													? "Получатель с обновлёнными правилами отклонил старое сообщение."
													: "Заполненное поле должно сохранять значение, которое ввёл пользователь."}
										</p>}
									</>
								) : (
									<p>
										{s.accepted} успешных обменов за {s.turn} ходов. Записей в
										хранилище — {s.rows.length}.
									</p>
								)}
								{practice ? <p>Разбор партии · вне зачёта</p> : <ScoreReceipt seed={seed} game="release-manager" round={level} points={timedOut ? 0 : releaseScore(s)} time={finishedAt ?? deadline ?? undefined} />}
                                {status === "won" && (
									<div className="rm-score">
										<strong data-testid="rm-score">{releaseScore(s)} / 1000</strong>
										<span>Очки за релиз</span>
										<p>Ходов выполнено {s.turn} при норме {c.parTurns}.{s.turn > c.parTurns && " Каждый лишний ход стоит 50 очков, минимум за победу — 500."}</p>
									</div>
								)}
								<p className="rm-total" data-testid="rm-total">Общий счёт <b>{points} / {releaseLevels.length * 1000}</b> · принято {wonCount} из {releaseLevels.length}.</p>
								{status === "won" && !nextLevel && (
									<details className="rm-standings" open>
										<summary>Итоги кампании</summary>
										<ol>{releaseLevels.map((n) => (
											<li key={n}><span>{campaign[n].title}</span><b>{progress.bests[n]?.score ?? "—"}</b></li>
										))}</ol>
									</details>
								)}
								{status === "won" && (
									<button type="button" className="rm-primary" onClick={() => nextLevel ? onNext(nextLevel, nextScenarioSeed("release-manager", nextLevel)) : onHome()}>
										{nextLevel ? "Следующий релиз →" : "В игровой зал →"}
									</button>
								)}
							</section>
						)}
						<div className="rm-tools arcade-action-rail">
							<button
								type="button"
								disabled={!s.log.length || timedOut || status === "won"}
								onClick={() => branch(s.log.length - 1)}
							>
								↶ Отменить ход (вне зачёта)
							</button>
							{status !== "playing" && (
								<button type="button" onClick={restart}>
									Начать заново
								</button>
							)}
						</div>
						<details open={s.status === "won" || undefined}>
							<summary>Условия приёмки</summary>
							<p className="rm-score-rule">1000 очков за победу за {c.parTurns} ход. или быстрее. Каждый лишний ход стоит 50 очков, минимум за победу — 500. В общий счёт идёт лучший результат этого релиза.</p>
							{goals(s).map(([g, ok]) => (
								<p key={g}>
									{ok ? "✓" : "○"} {g}
								</p>
							))}
						</details>
					</section>
					<section className="rm-lab rm-schema">
						<header className="rm-head rm-schemahead">
							<h2>Версии контракта</h2>
							<div className="rm-tabs">
								{(["request", "response"] as const).map((t) => (
									<button
										type="button"
										key={t}
										aria-pressed={side === t}
										onClick={() => tab(t)}
									>
										{t}
									</button>
								))}
							</div>
						</header>
						<Diff s={s} side={side} />
						<div className="rm-legend">
							* обязательное поле <span>┄</span> необязательное поле
						</div>
					</section>
				</div>
				{s.turn > 0 && (
					<details className="rm-history">
						<summary>История ходов · {s.turn}</summary>
						<ol>
							{s.log.map((k, i) => (
								<li key={i}>
									{actionLabel(k)}{" "}
									<button type="button" disabled={timedOut || status === "won"} onClick={() => branch(i)}>
										Разобрать с этого хода
									</button>
								</li>
							))}
						</ol>
					</details>
				)}
			</div>
		</main>
	);
}
