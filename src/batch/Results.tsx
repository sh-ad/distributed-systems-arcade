import { useState } from "react";
import {
	getBatchBlastResult,
	replayBatchBlast,
	type BatchBlastState,
} from "../sim/batchBlast";
import { Board } from "./Board";
import { medalText } from "./progress";
import { seconds, timer } from "./tutorial";
export function Results({
	game, receipt,
	openRecording,
	onHome,
	onRetry,
	onNext,
	reduced,
}: {
	game: BatchBlastState; receipt: React.ReactNode;
	openRecording?: boolean;
	onHome: () => void;
	onRetry: () => void;
	onNext: () => void;
	reduced: boolean;
}) {
	const r = getBatchBlastResult(game);
	const won = r.medal !== "none";
	const [replay, setReplay] = useState(!!openRecording);
	const [at, setAt] = useState(0);
	const b =
		game.batches.find((b) =>
			b.operationIds.some((id) => game.operations[id].failure === "deadline"),
		) ??
		[...game.batches].sort(
			(a, b) => b.operationIds.length - a.operationIds.length,
		)[0];
	const first = b
		? Math.min(...b.operationIds.map((id) => game.operations[id].deadlineTick))
		: null;
	const expired = Object.values(game.operations).find(
		(o) => o.failure === "deadline",
	);
	const watch = replay
		? replayBatchBlast(game.seed, game.level, game.actionLog, at)
		: null;
	return (
		<section className="bb-receipt arcade-result-sheet" data-testid="bb-result" data-success={won}>
			<div className="bb-ticket-edge" />
			<p className="bb-eyebrow">
				Уровень {game.level} · {game.config.title}
			</p>
			<h1>{won ? "Смена закрыта" : "Попробуем ещё?"}</h1>
            {receipt}
			<p className="bb-medal">
				{medalText[r.medal]} · {Math.round(r.onTimeRate * 100)}% вовремя
			</p>
			<div className="bb-tally">
				<strong>
					{r.timelySuccess}
					<small> / {r.totalArrivals}</small>
				</strong>
				<span>ответов в срок</span>
			</div>
			<p>
				Потери по сроку — {r.failed - r.overflow - r.escaped}, при переполнении — {r.overflow}, на выходе — {r.escaped}. За совместную отправку
				сэкономлено <b>{r.savedWorkUnits} ед. работы</b>.
			</p>
			{b && first !== null ? (
				<blockquote>
					Батч ×{b.operationIds.length} ушёл на {seconds(b.dispatchedTick)} с.
					Ответ на {seconds(b.finishTick)} с, первый дедлайн на {seconds(first)}{" "}
					с.
				</blockquote>
			) : expired ? (
				<blockquote>
					Посылка ждала с {seconds(expired.arrivedTick)} с. Её срок истёк на{" "}
					{seconds(expired.deadlineTick)} с.
				</blockquote>
			) : null}
			<p>
				Throughput — число завершённых операций за секунду. Latency — время от
				входа до ответа. Общая отправка экономит работу, ожидание соседей
				расходует срок.
			</p>
			{game.level === 3 && (
				<p>
					В Kafka размер накопления ограничивает batch.size, время ожидания —
					linger.ms. Дорожка и цены относятся к этой игре.
				</p>
			)}
			<details>
				<summary>Статистика смены</summary>
				<dl>
					<dt>Самый длинный каскад</dt>
					<dd>{r.longestCascade}</dd>
					<dt>Работа</dt>
					<dd>{r.workUnits} ед.</dd>
					{game.config.workLimit !== undefined && (
						<>
							<dt>Бюджет золота</dt>
							<dd>{game.config.workLimit} ед.</dd>
						</>
					)}
					<dt>Средний размер батча</dt>
					<dd>{r.meanBatchSize.toFixed(1)}</dd>
					<dt>p95 latency в срок</dt>
					<dd>{r.p95Latency === null ? "—" : seconds(r.p95Latency) + " с"}</dd>
					<dt>Пропускная способность</dt>
					<dd>{r.throughput.toFixed(2)} оп/с</dd>
					<dt>Очки</dt>
					<dd>{r.score}</dd>
					<dt>В срок в крупных батчах</dt>
					<dd>{r.comboScore}</dd>
				</dl>
			</details>
			<div className="bb-result-actions">
				{won && game.level < 6 && (
					<button
						type="button"
						className="bb-primary"
						data-testid="bb-next"
						onClick={onNext}
					>
						Следующий уровень →
					</button>
				)}
				<button
					type="button"
					className={won && game.level < 6 ? "" : "bb-primary"}
					data-testid="bb-retry"
					onClick={onRetry}
				>
					Повторить сценарий
				</button>
				<button
					type="button"
					onClick={() => {
						setReplay(!replay);
						setAt(b?.dispatchedTick ?? 0);
					}}
				>
					{replay ? "Закрыть запись" : "Посмотреть запись"}
				</button>
				<button type="button" onClick={onHome}>
					В игровой зал
				</button>
			</div>
			{watch && (
				<div className="bb-record">
					<label>
						Запись · {timer(at)}
						<input
							type="range"
							min="0"
							max={game.tick}
							value={at}
							onChange={(e) => setAt(+e.target.value)}
						/>
					</label>
					<Board
						game={watch}
						aiming={false}
						selectedGap={null}
						selectedChip={null}
						onShoot={() => {}}
						onSelectGap={() => {}}
						onSend={() => {}}
						onSelectChip={() => {}}
						blocked
						reduced={reduced}
					/>
				</div>
			)}
		</section>
	);
}
