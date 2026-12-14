import { useState, type ReactNode } from "react";
import { cleanName, readPlayer, savePlayer } from "./player";

export function PlayerEntry({ children }: { children: ReactNode }) {
	const [player, setPlayer] = useState(readPlayer);
	if (player) return children;
	return <main className="player-entry"><form onSubmit={event => {
		event.preventDefault();
		const data = new FormData(event.currentTarget);
		const name = { first: cleanName(String(data.get("first"))), last: cleanName(String(data.get("last"))) };
		setPlayer(savePlayer(name));
	}}>
		<h1>Как тебя зовут?</h1>
		<p>Имя и фамилия появятся в итогах партии и сохранятся в этом браузере. Для учёта результатов тебе будет присвоен код из пяти символов.</p>
		<label>Имя<input name="first" autoComplete="given-name" required pattern={".*\\S.*"} maxLength={80} /></label>
		<label>Фамилия<input name="last" autoComplete="family-name" required pattern={".*\\S.*"} maxLength={80} /></label>
		<button type="submit">Продолжить</button>
	</form></main>;
}
