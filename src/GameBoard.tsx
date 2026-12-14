import { beginAttempt, currentAttempt } from "./score";
import { useGameHelpOpen } from "./ui/GameEntry";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FirstRoundGuide } from "./ui/FirstRoundGuide";
import {
	explain,
	getResult,
	roundNames, decisionTime,
	type Decision,
	type ExactlyOnceState,
} from "./sim/exactlyOnce";
import type { Mode } from "./profile";

export function GameBoard({
	game,
	mode,
	onDecision,
	onNext,
}: {
	game: ExactlyOnceState;
	mode: Mode;
	onDecision: (action: Decision) => void;
	onNext: () => void;
}) {
	useEffect(() => {
        if (!game.decisions.length || !currentAttempt("exactly-once")) beginAttempt("exactly-once");
    }, [game.decisions.length]);
	const latest = game.decisions.at(-1);
	const event = game.events[game.decisions.length - (game.feedback ? 1 : 0)];
	const result = getResult(game);
	const helpOpen = useGameHelpOpen();
	const limit = decisionTime(game.level, event.number - 1);
	const [remaining, setRemaining] = useState(limit);
	const deadline = useRef(0);
	const saved = useRef(limit);
	const decideRef = useRef(onDecision);
	useLayoutEffect(() => { decideRef.current = onDecision; }, [onDecision]);
	useLayoutEffect(() => {
		saved.current = limit;
		setRemaining(limit);
	}, [event.number, limit]);
	useLayoutEffect(() => {
		if (game.feedback || helpOpen) return;
		deadline.current = performance.now() + saved.current;
		const update = () => {
			if (!deadline.current) return;
			const left = Math.max(0, deadline.current - performance.now());
			setRemaining(left);
			if (left === 0) {
				deadline.current = 0;
				decideRef.current("timeout");
			}
		};
		const id = window.setInterval(update, 50);
		return () => {
			clearInterval(id);
			saved.current = Math.max(0, deadline.current - performance.now());
			deadline.current = 0;
		};
	}, [event.number, game.feedback, helpOpen]);
	const answer = useRef<HTMLButtonElement>(null);
	const proceed = useRef<HTMLButtonElement>(null);
	const shouldFocus = useRef(false);
	useEffect(() => {
		if (shouldFocus.current)
			(game.feedback ? proceed : answer).current?.focus({
				preventScroll: true,
			});
		shouldFocus.current = false;
	}, [game.feedback]);
	useEffect(() => {
		function handle(e: KeyboardEvent) {
			if (
				e.repeat ||
				e.altKey ||
				e.ctrlKey ||
				e.metaKey ||
				document.querySelector(
					'dialog[open], [role="dialog"][aria-modal="true"]',
				) ||
				(e.target as HTMLElement)?.matches("input,select,textarea")
			)
				return;
			if (!game.feedback && (e.key === "1" || e.key === "2")) {
				e.preventDefault();
				shouldFocus.current = true;
				choose(e.key === "1" ? "credit" : "skip", true);
			}
		}
		window.addEventListener("keydown", handle);
		return () => window.removeEventListener("keydown", handle);
	}, [game.feedback, onDecision]);
	const first = game.events[0],
		second = game.events[1];
	const firstPaid = game.decisions[0]?.action === "credit";
	const steps = [
		{
			title: "Запомни первый ID",
			body: `Перед тобой ${first.id}. Начисли ${first.amount} ₽: раньше этот платёж не поступал.`,
		},
		{
			title: "Сравни ID двух платежей",
			body: `Сумма снова ${second.amount} ₽, но ID теперь ${second.id}. Это отдельный платёж, его нужно начислить.`,
		},
		firstPaid
			? {
					title: "Узнай знакомый ID",
					body: `${first.id} был на первой квитанции. Деньги уже начислены — выбери «Пропустить повтор».`,
				}
			: {
					title: "Вспомни своё решение",
					body: `Первую доставку ${first.id} ты пропустил. Деньги ещё можно начислить по этой квитанции.`,
				},
	];
	function choose(action: Decision, keyboard: boolean) {
		shouldFocus.current = keyboard;
		if (!deadline.current) return;
		const expired = performance.now() >= deadline.current;
		deadline.current = 0;
		onDecision(expired ? "timeout" : action);
	}
	return (
		<div className="eo-layout">
			<header className="eo-heading">
				<div>
					<span>Раунд {game.level} из {roundNames.length}</span>
					<h1>{roundNames[game.level - 1]}</h1>
				</div>
				<p>Начисляй каждый платёж один раз. Запоминай его ID.</p>
			</header>
			<section
				data-testid="field"
				className="eo-counter"
				aria-label="Приём платежей"
			>
				<div className="eo-track">
					<b>
						Доставка {event.number} из {game.events.length}
					</b>
					<progress
						max={game.events.length}
						value={game.decisions.length}
						aria-label="Обработано доставок"
					/>
				</div>
				<div className="eo-clock" role="timer" aria-label="Время на решение">{game.feedback ? "Ответ принят" : `На решение: ${(remaining / 1000).toFixed(1).replace(".", ",")} с`}</div>
				<div className="eo-surface">
					<div className="eo-ticket" key={event.number}>
						<div className="eo-ticket-head">
							<b>Платёж</b>
							<span>Доставка № {event.number.toString().padStart(2, "0")}</span>
						</div>
						<div className="eo-id">
							<span>ID платежа</span>
							<strong data-testid="payment-id">{event.id}</strong>
						</div>
						<div className="eo-ticket-foot">
							<span>К начислению</span>
							<b data-testid="payment-amount">{event.amount} ₽</b>
						</div>
					</div>
					<div className="eo-actions">
						{game.feedback ? (
							<button
								type="button"
								ref={proceed}
								className="eo-next"
								data-testid="next-delivery"
								onClick={(e) => {
									shouldFocus.current = e.detail === 0;
									onNext();
								}}
							>
								{game.decisions.length === game.events.length
									? "Подвести итог"
									: "Следующая доставка"}
							</button>
						) : (
							<>
								<button
									type="button"
									ref={answer}
									className="eo-credit"
									data-testid="credit"
									onClick={(e) => choose("credit", e.detail === 0)}
								>
									<kbd>1</kbd>Начислить
								</button>
								<button
									type="button"
									className="eo-skip"
									data-testid="skip"
									onClick={(e) => choose("skip", e.detail === 0)}
								>
									<kbd>2</kbd>Пропустить повтор
								</button>
							</>
						)}
					</div>
					{game.feedback && latest && (
						<div
							className={
								"eo-feedback " + (latest.correct ? "is-correct" : "is-error")
							}
							role="status"
							data-testid="decision-feedback"
						>
							<strong>{latest.action === "timeout" ? "Время вышло" : latest.correct ? "Верно" : "Ошибка"}</strong>
							<span>{explain(latest)}</span>
						</div>
					)}
					{!game.feedback && (
						<FirstRoundGuide
							game="exactly-once"
							step={game.decisions.length}
							steps={steps}
							eligible={mode === "практика" && game.level === 1}
						/>
					)}
				</div>
			</section>
			<aside className="eo-ledger" aria-label="Счёт смены">
				<h2>Счёт смены</h2>
				<div>
					<span>Начислено</span>
					<strong data-testid="balance">
						{result.balance.toLocaleString("ru-RU")} ₽
					</strong>
				</div>
				<div>
					<span>Верных решений</span>
					<b data-testid="accuracy">
						{result.correct} из {game.decisions.length}
					</b>
				</div>
			</aside>
		</div>
	);
}
