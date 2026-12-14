import { useEffect, useState } from "react";
import { bestScore, checkCode, finishAttempt } from "./score";
import type { ArcadeGame } from "./ui/gameBriefs";

export function ScoreReceipt({ game, points, time }: { game: ArcadeGame; points: number; time?: number }) {
	const [receipt, setReceipt] = useState<Awaited<ReturnType<typeof finishAttempt>>>();
	const [code, setCode] = useState("");
	useEffect(() => {
		const run = finishAttempt(game, points, time);
		setReceipt(run);
		let live = true;
		if (run?.end !== undefined && run.points !== undefined) {
			void checkCode(game, run.start, run.end - run.start, run.points)
				.then(value => { if (live) setCode(value); })
				.catch(() => { if (live) setCode("недоступен"); });
		}
		return () => { live = false; };
	}, [game, points, time]);
	if (!receipt || receipt.end === undefined) return null;
	const seconds = receipt.end - receipt.start;
	const date = new Date(receipt.start * 1000);
	return <section aria-label="Итоги партии" className="score-receipt">
		<h3>Итоги партии</h3>
		<p>Очки за партию <strong>{receipt.points}</strong> · Личный рекорд <strong>{bestScore(game)}</strong></p>
		<p>Запуск <time dateTime={date.toISOString()}>{date.toLocaleString("ru-RU", {timeZone: "UTC"})} UTC</time></p>
		<p>Время игры <b>{Math.floor(seconds / 60)} мин {seconds % 60} с</b></p>
		<p>Контрольный код <strong><code>{code || "…"}</code></strong></p>
	</section>;
}
