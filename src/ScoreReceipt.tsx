import { useEffect, useState } from "react";
import { bestScore, checkCode, finishAttempt, type Attempt } from "./score";
import { gameBriefs, type ArcadeGame } from "./ui/gameBriefs";

export function ScoreReceipt({ game, points, time, round, seed }: { game: ArcadeGame; points: number; time?: number; round?: number; seed?: number }) {
	const [receipt, setReceipt] = useState<Awaited<ReturnType<typeof finishAttempt>>>();
	useEffect(() => { setReceipt(finishAttempt(game, points, time, round, seed)); }, [game, points, time, round, seed]);
	return receipt ? <ReceiptDetails game={game} receipt={receipt} /> : null;
}

export function ReceiptDetails({ game, receipt, archived = false }: {game: ArcadeGame; receipt: Attempt; archived?: boolean}) {
	const [code, setCode] = useState("");
	useEffect(() => {
		const run = receipt;
		let live = true;
		if (run?.player && run.end !== undefined && run.points !== undefined) {
			void checkCode(game, run.start, run.end - run.start, run.points, run.player)
				.then(value => { if (live) setCode(value); })
				.catch(() => { if (live) setCode("недоступен"); });
		}
		return () => { live = false; };
	}, [game, receipt]);
	if (!receipt || receipt.end === undefined) return null;
	const seconds = receipt.end - receipt.start;
	const date = new Date(receipt.start * 1000);
	return <section aria-label="Итоги партии" className="score-receipt">
		<h3>{archived ? gameBriefs[game].name : "Итоги партии"}</h3>
		{receipt.round && <p>Раунд {receipt.round}</p>}
		{receipt.player && <p>Игрок <strong>{receipt.player.first} {receipt.player.last}</strong></p>}
		{receipt.player?.code && <p>Код участника <strong>{receipt.player.code}</strong></p>}
		<p>Очки за партию <strong>{receipt.points}</strong> · Личный рекорд <strong>{bestScore(game)}</strong></p>
		<p>Запуск <time dateTime={date.toISOString()}>{date.toLocaleString("ru-RU", {timeZone: "UTC"})} UTC</time></p>
		<p>Время игры <b>{Math.floor(seconds / 60)} мин {seconds % 60} с</b></p>
		<p>Контрольный код <strong><code>{receipt.player ? code || "…" : "—"}</code></strong></p>
	</section>;
}
