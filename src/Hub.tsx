import { readCheckpoint } from "./attemptSeed";
import { ResendResults } from "./ResendResults";
import { ReceiptDetails } from "./ScoreReceipt";
import { cleanName, participants, readPlayer, savePlayer, selectPlayer } from "./player";
import { ScoreCheck } from "./ScoreCheck";
import { bestScore, clearScores, savedReceipts } from "./score";
import { gameBriefs, type ArcadeGame } from "./ui/gameBriefs";
import { readNetworkProgress, networkKey } from "./networkProgress";
import { useMemo, useState, type ReactNode } from "react";
import {
	readProgress,
	saveProgress as saveRetry,
	preferredLevel,
	medalNames,
} from "./retry/progress";
import {
	campaign,
	releaseLevels,
	replay as replayRelease,
	type Level as ReleaseLevel,
} from "./sim/releaseManager";
import { campaignScore, clearRelease, readRelease } from "./releaseProgress";
import { roundNames, type Level } from "./sim/exactlyOnce";
import {
	readBatchProgress,
	updateBatchProgress,
	medalText,
} from "./batch/progress";
import type { BatchBlastLevel } from "./batch/levelConfig";
import { rebuild, type Profile, type Tape } from "./profile";
import { clearGameIntros } from "./ui/GameEntry";
import { resetFirstRoundGuides } from "./ui/FirstRoundGuide";
import { ArcadeTopbar } from "./ui/ArcadeTopbar";
export const levels = roundNames;
function ParticipantList() {
	const [active, setActive] = useState(readPlayer);
	return <section className="roster-page" aria-label="Участники">
		<p><strong>{active?.first} {active?.last}</strong> · Код <code>{active?.code}</code></p>
		<h2>Сохранённые участники</h2>
			<p>Профили сохранены в этом браузере.</p>
			<ul>{participants().map(person => <li key={person.code}>
				<button type="button" disabled={active?.code === person.code} onClick={() => setActive(selectPlayer(person))}>
					{person.first} {person.last} · {person.code}
				</button>
			</li>)}</ul>
			<form onSubmit={event => {
				event.preventDefault();
				const form = event.currentTarget;
				const data = new FormData(form);
				setActive(savePlayer({ first: cleanName(String(data.get("first"))), last: cleanName(String(data.get("last"))) }));
				form.reset();
			}}>
				<label>Имя <input required pattern={".*\\S.*"} name="first" maxLength={80} /></label>
				<label>Фамилия <input required pattern={".*\\S.*"} name="last" maxLength={80} /></label>
				<button type="submit">Добавить участника</button>
			</form>
	</section>;
}

export function Hub({
	profile,
	start,
	startRelease,
	startNetwork,
	startRetry,
	startIndex,
	startBatch,
	resume,
	challenge,
	reviewFailure,
	reset,
}: {
	profile: Profile;
	start: (l: Level) => void;
	startNetwork: () => void;
	startRetry: (level?: import("./retry/campaign").Level) => void;
	startIndex: () => void;
	startBatch: (
		level?: BatchBlastLevel,
		seed?: number,
		recording?: boolean,
	) => void;
	startRelease: (level: ReleaseLevel, seed?: number, resume?: boolean) => void;
	resume: () => void;
	challenge: () => void;
	reviewFailure: (t: Tape) => void;
	reset: () => void;
}) {
	const [tab, setTab] = useState("Играть");
	const [confirm, setConfirm] = useState(false);
	const release = readRelease();
	const batch = readBatchProgress();
	const retry = readProgress();
	const records = Object.values(profile.awards).sort(
		(a, b) => b.score - a.score,
	);
	const canResumeExactly = useMemo(
		() => Boolean(profile.last && !rebuild(profile.last).finished),
		[profile.last],
	);
	const retrySession = readCheckpoint<{level: import("./retry/campaign").Level;phase:string}>("retry-storm");
	const batchSession = readCheckpoint<{level:BatchBlastLevel;finished:boolean;started:boolean}>("batch-blast");
	const nextRetry = retrySession && retrySession.phase !== "results" ? retrySession.level : preferredLevel(retry);
	const last = release.last;
	const lastWon =
		last &&
		last.finishedAt !== null &&
		replayRelease(last.level, last.seed, last.log, last.handoff).status === "won";
	const lastRelease =
		last &&
		!lastWon &&
		(last.log.length || last.deadline !== null || last.level > 1)
			? last
			: undefined;
	const expired =
		lastRelease?.deadline != null && lastRelease.deadline <= Date.now();
	const nextRelease = releaseLevels.find((level) => !release.bests[level]) ?? 1;
	const releaseCount = Object.keys(release.bests).length;
	const releaseTotal = campaignScore(release).toLocaleString("ru-RU");
	const network = readNetworkProgress();
	const retryCount = Object.keys(retry.medals).length;
	const batchBest = batch.bests.reduce(
		(best, award) => Math.max(best, award.score),
		0,
	);
	const hasRecords = Boolean(Object.keys(gameBriefs).some(g => bestScore(g as ArcadeGame) !== undefined) ||
		records.length ||
			batch.bests.length ||
			retryCount ||
			releaseCount ||
			network.best,
	);
	const stations: {
		kind: "release" | "index" | "network" | "retry" | "batch" | "exactly";
		name: string;
		genre: string;
		description: string;
		id: string;
		label?: string;
		progress?: string;
		play: () => void;
		extra?: ReactNode;
	}[] = [
		{
			kind: "release",
			name: "Release Manager",
			genre: "Миграция API",
			description:
				"Обновляй сервис, пока им пользуются клиенты.",
			id: "release-start-1",
			label: lastRelease
				? `${expired ? "Повторить" : "Продолжить"} релиз ${lastRelease.level}`
				: releaseCount && releaseCount < releaseLevels.length
					? `Начать релиз ${nextRelease}`
					: "Играть",
			play: () =>
				lastRelease
					? startRelease(lastRelease.level, lastRelease.seed, !expired)
					: startRelease(nextRelease),
			progress: releaseCount
				? `Принято ${releaseCount} из ${releaseLevels.length} · ${releaseTotal} / 10 000 очков`
				: undefined,
		},
		{
			kind: "index",
			name: "Index Factory",
			genre: "Стратегия поиска",
			description:
				"Построй индекс и сравни стоимость поиска и записи за 12 месяцев.",
			id: "index-start",
			play: startIndex,
		},
		{
			kind: "network",
			name: "Network Sweeper",
			genre: "Сетевая головоломка",
			description: "Сравни две точки сети и найди три доступных сервера.",
			id: "network-start",
			play: startNetwork,
			label: network.actions.length ? "Открыть миссию" : "Играть",
			progress: network.best
				? `Лучший результат: ${network.best} очк.`
				: undefined,
		},
		{
			kind: "retry",
			name: "Retry Storm",
			genre: "Защита сервиса",
			description: "Построй линию башен и удержи шлюз, когда придут повторы.",
			id: "rs-hub",
			label: nextRetry > 1 ? "Продолжить" : "Играть",
			play: () => startRetry(nextRetry),
			progress: retryCount ? `Пройдено уровней: ${retryCount} из 6` : undefined,
		},
		{
			kind: "batch",
			name: "Batch Blast",
			genre: "Цветные цепочки",
			description: "Стреляй в цепочку посылок и собирай тройки одного цвета.",
			id: "batch-start-1",
			label: batchSession?.started && !batchSession.finished ? "Продолжить" : "Играть",
			play: () => startBatch(batchSession?.started && !batchSession.finished ? batchSession.level : 1),
			progress: batch.bests.length ? `Личный рекорд: ${batchBest}` : undefined,
			extra: (
				<details>
					<summary>Уровни</summary>
					{([2, 3, 4, 5, 6] as const).map((l) => (
						<button
							type="button"
							key={l}
							data-testid={`batch-start-${l}`}
							onClick={() => startBatch(l)}
						>
							Уровень {l}
						</button>
					))}
				</details>
			),
		},
		{
			kind: "exactly",
			name: "Exactly Once",
			genre: "Обработка платежей",
			description:
				"Запоминай ID платежей. Решай, какой перевод начислить, а какой уже был на счёте.",
			id: canResumeExactly ? "exactly-resume" : "hub-start-1",
			label: canResumeExactly ? "Продолжить" : "Играть",
			play: canResumeExactly ? resume : () => start(1),
			progress: records.length
				? `Личный рекорд: ${records[0].score} / 1000`
				: undefined,
			extra: (
				<details>
					<summary>Уровни</summary>
					{levels.map((_, i) => {
						const level = (i + 1) as Level;
						const best = records.find((record) => record.level === level);
						return (
							<button
								key={level}
								type="button"
								data-testid={
									level === 1 ? "exactly-level-1" : `hub-start-${level}`
								}
								onClick={() => start(level)}
							>
								Уровень {level}
								{best && ` · ${best.score} / 1000`}
							</button>
						);
					})}
					<button type="button" onClick={challenge}>
						Испытание на рекорд
					</button>
				</details>
			),
		},
	];
	return (
		<main className="home arcade-hub">
			<ArcadeTopbar
				action={
					<nav className="arcade-hub-tabs" aria-label="Разделы зала">
						{["Играть", "Рекорды", "Профиль"].map((x) => (
							<button
								type="button"
								key={x}
								aria-current={tab === x ? "page" : undefined}
								onClick={() => setTab(x)}
							>
								{x}
							</button>
						))}
					</nav>
				}
			/>
			{tab === "Играть" ? (
				<>
					<header className="libraryTitle arcade-intro">
						<h1>Игровой зал</h1>
						<p>
							Шесть игр по книге Мартина Клеппмана <br />
							«Высоконагруженные приложения»
						</p>
					</header>
					<div className="station-grid">
						{stations.map((station) => (
							<article
								className={`station-card station-${station.kind}`}
								key={station.kind}
							>
								<div className="station-preview" aria-hidden="true" />
								<div className="station-copy">
									<small>{station.genre}</small>
									<h2>{station.name}</h2>
									<p>{station.description}</p>
									{station.progress && (
										<p className="station-progress">{station.progress}</p>
									)}
									<div className="station-launch">
										<button
											type="button"
											data-testid={station.id}
											onClick={station.play}
										>
											<span className="play-glyph" aria-hidden="true" />
											{station.label ?? "Играть"}
										</button>
										{station.extra}
									</div>
								</div>
							</article>
						))}
					</div>
				</>
			) : (
				<section className="archive">
					<h1>{tab}</h1>
					{tab === "Профиль" && <ParticipantList />}
					{tab === "Рекорды" && <section aria-label="Личные рекорды"><h2>Лучшие очки за одну партию</h2><p>{readPlayer()?.first} {readPlayer()?.last}</p>
						{(Object.keys(gameBriefs) as ArcadeGame[]).map(game => {
							const score = bestScore(game);
                            return <p key={game}>{gameBriefs[game].name} · <strong>{score ?? "Ещё нет результата"}</strong></p>;
						})}
					<ResendResults receipts={savedReceipts()} />
					<ScoreCheck />
                    {savedReceipts().map(({game, run}, i) => <ReceiptDetails key={game + "-" + run.start + "-" + i} game={game} receipt={run} archived />)}
                    </section>}
					{tab === "Рекорды" && releaseCount > 0 && (
						<p data-testid="release-campaign-score">
							Release Manager · Принято {releaseCount} из {releaseLevels.length}{" "}
							· <strong>{releaseTotal} / 10 000 очков</strong>
						</p>
					)}
					{tab === "Рекорды" &&
						Object.entries(retry.medals).map(([level, medal]) => (
							<article key={"retry-" + level}>
								<b>Retry Storm · Уровень {level}</b>
								<strong>{medalNames[medal!]}</strong>
							</article>
						))}
					{tab === "Рекорды" &&
						Object.values(release.bests).map((r) => (
							<article key={r.level + "-" + r.seed}>
								<b>
									Релиз {r.level} · {campaign[r.level].title}
								</b>
								<span>
									Ходов {replayRelease(r.level, r.seed, r.log, r.handoff).turn} · цель {campaign[r.level].parTurns}
								</span>
								<strong>{r.score} / 1000</strong>
							</article>
						))}
					{tab === "Рекорды" && batch.last && (
						<button
							type="button"
							onClick={() =>
								batch.last &&
								startBatch(batch.last.level, batch.last.seed, true)
							}
						>
							Разобрать последнюю смену Batch Blast
						</button>
					)}
					{tab === "Рекорды" &&
						batch.bests.map((award) => (
							<article key={"batch-" + award.level + "-" + award.seed}>
								<b>Batch Blast · Уровень {award.level}</b>
								<span>
									Сценарий {award.seed} · {medalText[award.medal]}
								</span>
								<strong>{award.score} очков</strong>
							</article>
						))}
					{tab === "Рекорды" && network.best > 0 && (
						<article>
							<b>Network Sweeper</b>
							<strong>{network.best} очк.</strong>
						</article>
					)}
					{tab === "Рекорды" && !hasRecords && (
						<p>Заверши смену. Здесь появятся твои результаты.</p>
					)}
					{
						records.map((a) => (
							<article key={[a.level, a.seed, a.mode].join("-")}>
								<b>{levels[a.level - 1]}</b>
								<span>
									Сценарий {a.seed} · {a.mode}
								</span>
								<strong>{a.score} / 1000</strong>
							</article>
						))}
					{tab === "Рекорды" &&
						Object.values(profile.failures).map(
							(t) =>
								t && (
									<article key={t.level}>
										<span>
											Последняя неудачная попытка · {levels[t.level - 1]}
										</span>
										<button type="button" onClick={() => reviewFailure(t)}>
											Разобрать смену {t.level}
										</button>
									</article>
								),
						)}
					{tab === "Рекорды" && (
						<button
							type="button"
							onClick={() => {
								if (confirm) {
									clearScores();
                                    clearRelease();
									resetFirstRoundGuides();
									clearGameIntros();
									try {
										localStorage.removeItem(networkKey);
									} catch {
										/* Storage is optional. */
									}
									saveRetry({ ...retry, medals: {} });
									updateBatchProgress((p) => ({ ...p, bests: [], last: null }));
									reset();
									setConfirm(false);
								} else setConfirm(true);
							}}
						>
							{confirm ? "Подтвердить сброс" : "Сбросить локальный прогресс"}
						</button>
					)}
					{confirm && (
						<button type="button" onClick={() => setConfirm(false)}>
							Отмена
						</button>
					)}
				</section>
			)}
		</main>
	);
}
