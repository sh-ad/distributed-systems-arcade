import { useState } from "react";
import { checkCode } from "./score";
import { gameBriefs, type ArcadeGame } from "./ui/gameBriefs";

export function ScoreCheck() {
	const [message, setMessage] = useState("");
	return <details><summary>Проверить контрольный код</summary>
		<form onSubmit={async e => {
			e.preventDefault();
			const data = new FormData(e.currentTarget);
			const game = data.get("game") as ArcadeGame;
			const start = Date.parse(String(data.get("start")) + "Z") / 1000;
			const expected = await checkCode(game, start, Number(data.get("minutes")) * 60 + Number(data.get("seconds")), Number(data.get("points")), {first: String(data.get("first")), last: String(data.get("last"))});
			setMessage(expected === String(data.get("code")).trim().toUpperCase() ? "Код совпадает с данными партии." : "Код и данные партии не совпадают.");
		}} onChange={() => setMessage("")} className="score-check">
			<label>Имя <input name="first" required /></label>
			<label>Фамилия <input name="last" required /></label>
			<label>Игра <select name="game">{Object.entries(gameBriefs).map(([id, g]) => <option key={id} value={id}>{g.name}</option>)}</select></label>
			<label>Запуск (UTC) <input name="start" type="datetime-local" step="1" required /></label>
			<label>Время игры, мин <input name="minutes" type="number" min="0" required /></label>
			<label>Секунды <input name="seconds" type="number" min="0" max="59" required /></label>
			<label>Очки <input name="points" type="number" min="0" required /></label>
			<label>Код <input name="code" minLength={6} maxLength={6} required /></label>
			<button type="submit">Проверить</button><output aria-live="polite">{message}</output>
		</form>
	</details>;
}
