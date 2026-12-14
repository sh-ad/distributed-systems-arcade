import { freshSeed, readCheckpoint, saveCheckpoint } from "./attemptSeed";
import { ScoreReceipt } from "./ScoreReceipt";
import { beginAttempt } from "./score";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArcadeTopbar } from "./ui/ArcadeTopbar";
import { FirstRoundGuide } from "./ui/FirstRoundGuide";
import { useGameHelpOpen } from "./ui/GameEntry";
import {
	applyRetryStormAction,
	createRetryStormState,
	fixedTower,
	replayRetryStorm,
	type RetryStormAction,
} from "./sim/retryStorm";
import { Board } from "./retry/Board";
import { missions, modules, waveEvent, type Kind, type Level } from "./retry/campaign";
import { useWaveClock } from "./retry/input";
import { Result } from "./retry/Result";
import { medalFor } from "./retry/metrics";
import { preferredLevel, readProgress, saveProgress } from "./retry/progress";
import { firstWaveSteps } from "./retry/tutorial";
import "./retry-storm.css";

type Props = {
	level?: Level;
	seed?: number;
	onHome: () => void;
	onLevel: (level: Level, seed: number) => void;
	sound: () => void;
};
const allKinds = Object.keys(modules) as Kind[];
export function RetryStorm({
	level,
	seed = 1207,
	onHome,
	onLevel,
	sound,
}: Props) {
	const [profile, setProfile] = useState(readProgress);
	const [s, set] = useState(() => {
		const saved = readCheckpoint<ReturnType<typeof createRetryStormState>>("retry-storm");
		const mission = level ?? preferredLevel(profile);
		if (saved?.seed === seed && saved.level === mission) return saved;
		beginAttempt("retry-storm");
		return createRetryStormState(seed, mission);
	});
	const latest = useRef(s);
	latest.current = s;
	useEffect(() => {
		const save = () => saveCheckpoint("retry-storm", latest.current);
		window.addEventListener("pagehide", save);
		return () => { save(); window.removeEventListener("pagehide", save); };
	}, []);
	const [kind, select] = useState<Kind>("dedup"),
		[slot, focus] = useState<number | null>(null);
	const [paused, pause] = useState(false),
		[at, scrub] = useState<number | null>(null);
	const [notice, note] = useState(""),
		[forecastOpen, setForecastOpen] = useState(false),
		[playingReplay, playReplay] = useState(false);
	const helpOpen = useGameHelpOpen();
	const replay = useMemo(
		() =>
			at === null ? null : replayRetryStorm(s.seed, s.level, s.actionLog, at),
		[at, s],
	);
	useEffect(() => {
		if (!playingReplay || at === null || at >= s.tick || helpOpen) return;
		const id = window.setTimeout(
			() => scrub((t) => (t === null ? null : Math.min(s.tick, t + 1))),
			100,
		);
		return () => clearTimeout(id);
	}, [playingReplay, at, s.tick, helpOpen]);
	const shown = replay ?? s,
		mission = missions[s.level],
		m = shown.metrics;
	const prep = shown.phase === "preparation",
		active = shown.phase === "running";
	const blocked = helpOpen || !!replay || paused;
	useWaveClock(s.phase === "running", paused, helpOpen, pause, set);
	const lastSound = useRef(0);
	useEffect(() => {
		if (
			!profile.muted &&
			!helpOpen &&
			s.phase === "running" &&
			s.metrics.answered > lastSound.current
		)
			sound();
		lastSound.current = s.metrics.answered;
	}, [s.metrics.answered, profile.muted, s.phase, helpOpen, sound]);
	useEffect(() => saveProgress(profile), [profile]);
	useEffect(() => {
		const medal = medalFor(s);
		if (!medal) return;
		const ranks = { gold: 3, silver: 2, bronze: 1 };
		setProfile((p) => {
			const old = p.medals[s.level];
			return old && ranks[old] >= ranks[medal]
				? p
				: { ...p, medals: { ...p.medals, [s.level]: medal } };
		});
	}, [s]);
	function act(a: RetryStormAction) {
		if (!blocked) {
            if (!profile.muted && (a.type === "startWave" || a.type === "vent" || a.type === "overclock")) sound();
			note("");
			set((old) => applyRetryStormAction(old, a));
		}
	}
	function hitPad(i: number) {
		if (blocked) return;
		focus(i);
		note("");
		if (s.towers[i] || s.phase === "intermission") return;
		if (s.credits < modules[kind].price) {
			note("Не хватает кредитов. За каждые три ответа поступает один кредит.");
			return;
		}
		act({ type: "build", slot: i, kind });
	}
	function restart() {
		onLevel(s.level, freshSeed());
	}
	const picked = slot === null ? null : shown.towers[slot];
	const step =
		s.phase === "intermission" ||
		s.phase === "results" ||
		s.waveIndex > 0 ||
		s.actionLog.some(
			(a) => a.action.type === "overclock" || a.action.type === "vent",
		)
			? firstWaveSteps.length
			: s.phase === "running"
				? 2
				: s.towers.some((t, i) => i !== fixedTower && t !== null)
					? 1
					: 0;
	const kit = allKinds.filter((k) => modules[k].level <= s.level);
	const risky = shown.towers.filter((t) => t && t.heat >= 70).length;
	const showControls = !replay && s.phase !== "results";
	const manual = active && !blocked;
	const actionAvailable =
		manual && shown.charges > 0 && shown.tick >= shown.chargeAt;
	return (
		<main
			className="rs-game"
			data-testid="rs-game"
			data-level={s.level}
			data-tick={shown.tick}
			data-phase={s.phase}
			data-paused={paused || helpOpen}
		>
			<ArcadeTopbar
				title="Retry Storm"
				onHome={onHome}
				progress={"Миссия " + s.level + " / 6"}
				action={
					<>
						<button
							type="button"
							aria-label={profile.muted ? "Включить звук" : "Выключить звук"}
							aria-pressed={!profile.muted}
							onClick={() => { if (profile.muted) sound(); setProfile((p) => ({ ...p, muted: !p.muted })); }}
						>
							{profile.muted ? "Звук выкл." : "Звук вкл."}
						</button>
						{active && !replay && (
							<button
								type="button"
								data-testid="rs-pause"
								onClick={() => pause(!paused)}
							>
								{paused ? "Продолжить" : "Пауза"}
							</button>
						)}
					</>
				}
			/>
			{s.phase === "results" && !replay ? (
				<Result
                    receipt={<ScoreReceipt seed={s.seed} game="retry-storm" round={s.level} points={Math.round(1000 * s.metrics.answered / Math.max(1, s.metrics.originals))} />}
					state={s}
					restart={restart}
					replay={() => {
						scrub(0);
						playReplay(true);
						focus(null);
					}}
					next={() => {
						if (s.level < 6) onLevel((s.level + 1) as Level, s.seed);
					}}
					home={onHome}
				/>
			) : (
				<div className="rs-layout">
					<header className="rs-head">
						<div>
							<h1>{mission.title}</h1>
                            <p><strong>{waveEvent(s.level, shown.waveIndex, s.seed).title}.</strong> {waveEvent(s.level, shown.waveIndex, s.seed).detail}</p>
							<p>
								Удержи шлюз и ответь {Math.round(mission.goal * 100)}% клиентов.
							</p>
						</div>
						<span className="rs-wave-no">
							Волна <b>{shown.waveIndex + 1}</b> / {mission.waves}
						</span>
					</header>
					<section className="rs-stage" aria-label="Поле обороны">
						<div className="rs-map-stats">
							<span>
								Шлюз{" "}
								<b>
									{shown.shield}/{mission.shield}
								</b>
							</span>
							<span>
								Ответы{" "}
								<b>
									{m.answered}/{m.originals}
								</b>
							</span>
							<span>
								Кредиты <b data-testid="rs-credits">{shown.credits}</b>
							</span>
						</div>
						<Board
							state={shown}
							selected={slot}
							paused={blocked}
							onPad={hitPad}
							disabled={blocked || !showControls}
						/>
						<div className="rs-map-caption">
							<span className="rs-logical">◇ Заявка</span>
							<span className="rs-copy">◎ Копия</span>
							{s.level >= 3 && <span>⬡ Тяжёлая</span>}
							<span className="rs-temp">
								Горячие башни <b>{risky}</b>
							</span>
						</div>
					</section>
					<section className="rs-console" aria-label="Управление обороной">
						{replay ? (
							<>
								<h2>Запись обороны</h2>
								<label>
									Время {(shown.tick / 10).toFixed(1)} с{" "}
									<input
										type="range"
										aria-label="Момент записи"
										min="0"
										max={s.tick}
										value={at ?? 0}
										onChange={(e) => {
											playReplay(false);
											scrub(Number(e.target.value));
										}}
									/>
								</label>
								<button
									type="button"
									onClick={() => {
										if (at === s.tick) {
											scrub(0);
											playReplay(true);
										} else playReplay(!playingReplay);
									}}
								>
									{at === s.tick
										? "С начала"
										: playingReplay
											? "Пауза записи"
											: "Продолжить запись"}
								</button>
								<button
									type="button"
									className="rs-primary"
									data-testid="rs-exit-replay"
									onClick={() => {
										playReplay(false);
										scrub(null);
									}}
								>
									К итогам
								</button>
							</>
						) : (
							<>
								<FirstRoundGuide
									game="retry-storm"
									step={step}
									steps={firstWaveSteps}
									eligible={s.level === 1 && !blocked}
								/>
								{shown.phase === "intermission" ? (
									<div className="rs-intermission">
										<h2>Волна отбита</h2>
										<p>
											Шлюз выдержал. Между волнами можно вернуть полную
											стоимость модулей и изменить схему.
										</p>
										<button
											type="button"
											className="rs-primary"
											data-testid="rs-next-wave"
											onClick={() => {
												act({ type: "nextWave" });
												focus(null);
											}}
										>
											Готовить следующую волну
										</button>
									</div>
								) : (
									<>
										{prep && (
											<button
												type="button"
												className="rs-primary"
												data-testid="rs-start"
												onClick={() => {
													act({ type: "startWave" });
													focus(null);
													setForecastOpen(false);
												}}
											>
												Начать волну <span aria-hidden="true">▶</span>
											</button>
										)}
										{active && (
											<div className="rs-pulses">
												<span>
													Импульсы <b>{shown.charges}/3</b>
													{paused
														? " · пауза"
														: shown.boostUntil > shown.tick
															? " · разгон"
															: shown.tick < shown.chargeAt
																? " · зарядка"
																: ""}
												</span>
												<div>
													<button
														type="button"
														data-testid="rs-overclock"
														disabled={!actionAvailable}
														onClick={() => act({ type: "overclock" })}
													>
														ϟ Разгон
													</button>
													<button
														type="button"
														data-testid="rs-vent"
														disabled={!actionAvailable}
														onClick={() => act({ type: "vent" })}
													>
														❄ Сброс тепла
													</button>
												</div>
											</div>
										)}
										<div className="rs-kit-heading">
											<h2>Модули</h2>
											<span>Цена в кредитах</span>
										</div>
										<div className="rs-kit">
											{kit.map((k) => (
												<button
													type="button"
													key={k}
													data-testid={"rs-tool-" + k}
													aria-pressed={kind === k}
													onClick={() => {
														select(k);
														focus(null);
														note("");
													}}
													disabled={blocked}
													style={{ borderInlineStartColor: modules[k].color }}
												>
													<i
														aria-hidden="true"
														style={{ color: modules[k].color }}
													>
														{modules[k].glyph}
													</i>
													<strong>{modules[k].name}</strong>
													<small>{modules[k].price}</small>
												</button>
											))}
										</div>
										<div className="rs-module-info" aria-live="polite">
											<b>
												{picked
													? "Площадка " +
														String.fromCharCode(65 + slot!) +
														" · " +
														modules[picked.kind].name
													: modules[kind].name}
											</b>
											<p>
												{notice || modules[picked?.kind ?? kind].description}
											</p>
											{picked && (
												<small>
													{picked.offline > shown.tick ? "Перегрев · " : ""}
													Тепло {Math.round(picked.heat)}/100 · срабатываний{" "}
													{picked.handled}
												</small>
											)}
											{picked && slot !== fixedTower && prep && (
												<button
													type="button"
													data-testid="rs-sell"
													onClick={() => {
														act({ type: "sell", slot: slot! });
														focus(null);
													}}
												>
													Отменить постройку
												</button>
											)}
										</div>
									</>
								)}
							</>
						)}
					</section>
					<section className="rs-forecast">
						<button
							type="button"
							className="rs-forecast-toggle"
							aria-expanded={forecastOpen}
							onClick={() => setForecastOpen(!forecastOpen)}
						>
							<b>Прогноз волны</b>
							<span>
								{shown.arrivals.length} заявок ·{" "}
								{shown.arrivals.filter((a) => a.echo).length} коротких
								тайм-аутов {forecastOpen ? "⌃" : "⌄"}
							</span>
						</button>
						<div className="rs-timeline" aria-hidden="true">
							{shown.arrivals.map((a) => (
								<i
									key={a.id}
									data-echo={a.echo > 0}
									style={{
										left:
											Math.min(
												99,
												(a.tick / ((shown.arrivals.at(-1)?.tick ?? 1) + 2)) *
													100,
											) + "%",
									}}
								/>
							))}
							<em
								style={{
									width:
										Math.min(
											100,
											(shown.elapsed / (shown.arrivals.at(-1)?.tick ?? 1)) *
												100,
										) + "%",
								}}
							/>
						</div>
						{forecastOpen && (
							<p>
								{shown.arrivals.filter((a) => a.work > 5).length} тяжёлых
								оригиналов. Метки показывают вход заявок; оранжевые отмечают
								клиентов с коротким тайм-аутом. Перегрев башни может вызвать
								дополнительные повторы.
							</p>
						)}
						{(active || replay) && (
							<p data-testid="rs-status">
								{shown.lastEvent} Попыток повтора {m.retries}, из них от
								перегрева {m.heatRetries}. Склеено {m.merged}, из кэша{" "}
								{m.cached}.
							</p>
						)}
					</section>
				</div>
			)}
		</main>
	);
}
