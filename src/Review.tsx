import {
	explain,
	getResult,
	roundNames,
	type ExactlyOnceState,
} from "./sim/exactlyOnce";

export function Review({
	game, receipt,
	onRetry,
	onNext,
	onHome,
}: {
	game: ExactlyOnceState; receipt: React.ReactNode;
	onRetry: () => void;
	onNext?: () => void;
	onHome: () => void;
}) {
	const result = getResult(game);
	return (
		<section
			className="eo-result"
			data-testid="result"
			data-success={result.success}
		>
			<span>{roundNames[game.level - 1]}</span>
			<h1>{result.success ? "Баланс сошёлся" : "Баланс не сошёлся"}</h1>
			<p>
				{result.success
					? "Каждый уникальный платёж начислен ровно один раз."
					: `Лишние начисления — ${result.extra} ₽. Недополучено — ${result.missing} ₽.`}
			</p>
			{receipt}
			<div className="eo-result-stats">
				<div>
					<span>Верных решений</span>
					<b>
						{result.correct} / {game.events.length}
					</b>
				</div>
				<div>
					<span>Результат</span>
					<b>{result.score} / 1000</b>
				</div>
				<div>
					<span>Начислено</span>
					<b>{result.balance} ₽</b>
				</div>
			</div>
			<div className="eo-result-actions">
				{onNext && (
					<button type="button" className="eo-credit" onClick={onNext}>
						Следующий раунд
					</button>
				)}
				<button type="button" className="eo-skip" onClick={onRetry}>
					Повторить эту очередь
				</button>
				<button type="button" className="eo-quiet" onClick={onHome}>
					В игровой зал
				</button>
			</div>
			<details>
				<summary>Разобрать решения ({game.decisions.length})</summary>
				<ol>
					{game.decisions.map((d) => (
						<li key={d.number}>
							<strong>
								{d.correct ? "✓" : "×"}{" "}
								{d.action === "credit" ? "Начислить" : d.action === "timeout" ? "Время истекло" : "Пропустить повтор"}
							</strong>
							<span>{explain(d)}</span>
						</li>
					))}
				</ol>
			</details>
		</section>
	);
}
