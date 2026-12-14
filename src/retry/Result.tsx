import type { RetryStormState } from "../sim/retryStorm";
import { won } from "../sim/retryStorm";
import { missions } from "./campaign";
import { medalFor } from "./metrics";
import { medalNames } from "./progress";
export function Result({
	state: s, receipt,
	restart,
	replay,
	next,
	home,
}: {
	state: RetryStormState; receipt: React.ReactNode;
	restart: () => void;
	replay: () => void;
	next: () => void;
	home: () => void;
}) {
	const win = won(s),
		medal = medalFor(s),
		m = s.metrics;
	return (
		<section className="rs-result" data-testid="rs-result" data-success={win}>
			<span className="rs-outcome">
				{medal ? medalNames[medal] : "Оборона прервана"}
			</span>
			<h1>
				{win
					? "Шлюз удержан"
					: s.shield === 0
						? "Шлюз перегружен"
						: "Слишком мало ответов"}
			</h1>
            {receipt}
			<p>
				Ответ получили {m.answered} из {m.originals} клиентов. Для победы нужно{" "}
				{Math.round(missions[s.level].goal * 100)}% и хотя бы одна единица
				прочности шлюза.
			</p>
			<dl>
				<div>
					<dt>Прошли в шлюз</dt>
					<dd>{m.leaks}</dd>
				</div>
				<div>
					<dt>Склеено копий</dt>
					<dd>{m.merged}</dd>
				</div>
				<div>
					<dt>Перегревы</dt>
					<dd>{m.overheats}</dd>
				</div>
				<div>
					<dt>Повторы от перегрева</dt>
					<dd>{m.heatRetries}</dd>
				</div>
			</dl>
			{!win && (
				<p>
					{m.overheats
						? "Радиатор между стреляющими башнями снижает нагрев обеих. Сброс тепла сразу возвращает перегретые башни в строй."
						: "Поставь обработчик ближе к выходу и дедупликатор у входа: они делят работу по типу пакета."}
				</p>
			)}
			<div className="rs-result-actions">
				<button
					type="button"
					className="rs-primary"
					data-testid="rs-restart"
					onClick={restart}
				>
					Ещё попытка
				</button>
				<button type="button" data-testid="rs-replay" onClick={replay}>
					Посмотреть запись
				</button>
				{win && s.level < 3 && (
					<button type="button" data-testid="rs-next-level" onClick={next}>
						Следующая миссия
					</button>
				)}
				<button type="button" onClick={home}>
					В игровой зал
				</button>
			</div>
		</section>
	);
}
