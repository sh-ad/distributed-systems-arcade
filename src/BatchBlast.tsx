import { freshSeed, readCheckpoint, saveCheckpoint } from "./attemptSeed";
import { ScoreReceipt } from "./ScoreReceipt";
import { beginAttempt } from "./score";
import { useGameHelpOpen } from "./ui/GameEntry";
import { FirstRoundGuide } from "./ui/FirstRoundGuide";
import { ArcadeTopbar } from "./ui/ArcadeTopbar";
import {
	useEffect,
	useRef,
	useState,
	type CSSProperties,
	type PointerEvent as ReactPointerEvent,
} from "react";
import {
	createBatchBlast,
	queueBatchBlastAction,
	stepBatchBlast,
	getBatchBlastResult,
	type BatchBlastAction,
} from "./sim/batchBlast";
import type { BatchBlastLevel as Level, BatchGroup } from "./batch/levelConfig";
import { Board } from "./batch/Board";
import { gapKey, shotTargets, type Gap } from "./batch/input";
import { pigments } from "./batch/renderer";
import {
	readBatchProgress,
	recordBatchRound,
	updateBatchProgress,
} from "./batch/progress";
import { replayBatchBlast } from "./batch/replay";
import { Results } from "./batch/Results";
import { seconds, timer, tip } from "./batch/tutorial";
import "./batch-blast.css";

const firstBatchSteps = [
	{
		title: "Прицелься пушкой",
		body: "На ленте рядом две посылки цвета первого снаряда. Нажми «Прицелиться». Пока выбираешь первый стык, часы стоят.",
	},
	{
		title: "Попади в цвет",
		body: "Выбери плюс рядом с парой цвета снаряда. Три одноцветные посылки уйдут одним батчем.",
	},
	{
		title: "Проследи за стыком",
		body: "После отправки края цепочки сойдутся. Если там соберётся новая тройка, она тоже отправится.",
	},
];
type Props = {
	level: Level;
	seed: number;
	openRecording?: boolean;
	onHome: () => void;
	onNext: (level: Level, seed: number) => void;
};
function Glyph({
	group,
	fraction = 1,
}: {
	group: BatchGroup;
	fraction?: number;
}) {
	const c = pigments[group];
	return (
		<span
			aria-hidden="true"
			className={"bb-orb bb-" + group}
			style={
				{
					"--orb": c.fill,
					"--hi": c.light,
					"--shade": c.dark,
					"--ink": c.ink,
					"--ring": Math.max(0, Math.min(1, fraction)) * 360 + "deg",
					"--clock": fraction <= 0.3 ? "#ffae56" : c.light,
				} as CSSProperties
			}
		>
			<i>{c.mark}</i>
			{fraction <= 0.1 && <b>!</b>}
		</span>
	);
}
export function BatchBlast(props: Props) {
	return <Round {...props} retry={() => props.onNext(props.level, freshSeed())} />;
}
function Round({
	level,
	seed,
	openRecording,
	onHome,
	onNext,
	retry,
}: Props & { retry: () => void }) {
	const [game] = useState(() => {
		const tape = openRecording && readBatchProgress().last;
		if (tape && tape.level === level && tape.seed === seed) {
			const recorded = replayBatchBlast(seed, level, tape.actions, tape.tick);
			if (recorded.finished && recorded.tick === tape.tick) return recorded;
		}
		const saved = readCheckpoint<ReturnType<typeof createBatchBlast>>("batch-blast");
		const gameState = createBatchBlast(seed, level);
		return saved?.seed === seed && saved.level === level ? saved : gameState;
	});
	const [, refresh] = useState(0);
	const [paused, setPaused] = useState(false);
	const [slow, setSlow] = useState(false);
	const [ready, setReady] = useState(game.started || game.tick > 0);
	useEffect(() => {
		if (openRecording) return;
		const save = () => saveCheckpoint("batch-blast", game);
		window.addEventListener("pagehide", save);
		return () => { save(); window.removeEventListener("pagehide", save); };
	}, [game, openRecording]);
	const helpOpen = useGameHelpOpen();
	const [ammoId, setAmmoId] = useState<string | null>(null);
	const [prefs, setPrefs] = useState(readBatchProgress);
	const [result, setResult] = useState(game.finished);
	const [aimId, setAimId] = useState<string | null>(null);
	const [gap, setGap] = useState<Gap | null>(null);
	const [selected, setSelected] = useState<string | null>(null);
	const [feedback, setFeedback] = useState<{
		text: string;
		until: number;
	} | null>(null);
	const [reduced, setReduced] = useState(
		() => matchMedia("(prefers-reduced-motion: reduce)").matches,
	);
	useEffect(() => {
		const q = matchMedia("(prefers-reduced-motion: reduce)");
		const update = () => setReduced(q.matches);
		q.addEventListener("change", update);
		return () => q.removeEventListener("change", update);
	}, []);
	const audio = useRef<AudioContext | null>(null);
	const gesture = useRef<{
		id: number;
		x: number;
		y: number;
		shotId: string;
		dragged: boolean;
		gap: Gap | null;
	} | null>(null);
	const pausedNow = useRef(false);
	const frameTime = useRef(0);
	const firstShotTick = useRef<number | null>(null);
	const panel = useRef<HTMLDivElement>(null);
	const ammo = game.ingress.slice(0, 2);
	const shot =
		game.operations[ammoId && ammo.includes(ammoId) ? ammoId : ammo[0]];
	const next = game.operations[ammo.find((id) => id !== shot?.id) ?? ""];
	const aiming = !!shot && aimId === shot.id;
	const disabled = paused || helpOpen || game.finished;
	const b = game.processor?.batch;
	const target = shotTargets(game.chain, game.head);
	const fraction = (o: { deadlineTick: number; arrivedTick: number }) =>
		(o.deadlineTick - game.tick) / (o.deadlineTick - o.arrivedTick);
	const notify = (text: string) => setFeedback({ text, until: game.tick + 18 });
	useEffect(() => {
		if (!helpOpen) return;
		frameTime.current = 0;
		gesture.current = null;
		setAimId(null);
		setGap(null);
	}, [helpOpen]);
	function swap() {
		if (!next || disabled || game.match) return;
		setAmmoId(next.id);
		if (aiming) setAimId(next.id);
		setFeedback(null);
	}
	function pause() {
		pausedNow.current = true;
		frameTime.current = 0;
		setPaused(true);
		gesture.current = null;
		setAimId(null);
	}
	function resume() {
		frameTime.current = 0;
		pausedNow.current = false;
		setPaused(false);
	}
	useEffect(() => {
		const hide = () => {
			if (document.hidden) pause();
		};
		document.addEventListener("visibilitychange", hide);
		window.addEventListener("blur", pause);
		return () => {
			document.removeEventListener("visibilitychange", hide);
			window.removeEventListener("blur", pause);
		};
	}, []);
	function prime() {
		if (!prefs.sound) return;
		try {
			audio.current ??= new AudioContext();
			void audio.current.resume().catch(() => {});
		} catch {
			/* Some browsers disable audio. */
		}
	}
	useEffect(
		() => () => {
			if (audio.current) void audio.current.close().catch(() => {});
		},
		[],
	);
	useEffect(() => {
		if (paused || helpOpen || !ready || game.finished) return;
		let frame = 0,
			carry = 0;
		frameTime.current = 0;
		const interval = slow ? 200 : 100;
		const step = (now: number) => {
			if (pausedNow.current || document.hidden) return;
			const previous = frameTime.current;
			frameTime.current = now;
			if (previous) carry += Math.max(0, now - previous);
			let changed = false;
			const lastEvent = game.events.at(-1);
			const batches = game.batches.length;
			while (carry >= interval && !game.finished) {
				stepBatchBlast(game);
				carry -= interval;
				changed = true;
			}
			if (changed) {
				refresh((i) => i + 1);
				const from = lastEvent ? game.events.indexOf(lastEvent) + 1 : 0;
				const fired = game.events.find(
					(event, i) => i >= from && event.type === "shot",
				);
				if (level === 1 && fired && firstShotTick.current === null) {
					firstShotTick.current = fired.tick;
				}
				const batch = game.batches[batches];
				if ((fired || batch) && prefs.haptics && navigator.vibrate)
					navigator.vibrate(
						batch && batch.operationIds.length >= 3 ? [14, 30, 18] : 10,
					);
				const ctx = audio.current;
				if (prefs.sound && ctx?.state === "running" && (fired || batch)) {
					const n = batch ? Math.min(5, batch.operationIds.length) : 1;
					for (let i = 0; i < n; i++) {
						const tone = ctx.createOscillator(),
							gain = ctx.createGain(),
							start = ctx.currentTime + i * 0.035;
						tone.type = "sine";
						tone.frequency.value = (batch ? 330 : 510) * Math.pow(1.26, i);
						gain.gain.setValueAtTime(0.045, start);
						gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.11);
						tone.connect(gain);
						gain.connect(ctx.destination);
						tone.start(start);
						tone.stop(start + 0.12);
					}
				}
			}
			if (!game.finished) frame = requestAnimationFrame(step);
		};
		frame = requestAnimationFrame(step);
		return () => cancelAnimationFrame(frame);
	}, [game, level, ready, paused, helpOpen, slow, prefs.sound, prefs.haptics]);
	useEffect(() => {
		if (!game.finished || openRecording) return;
		const r = getBatchBlastResult(game);
		recordBatchRound(
			{ level, seed, medal: r.medal, score: r.score },
			{ level, seed, tick: game.tick, actions: game.actionLog },
		);
		const id = setTimeout(() => setResult(true), reduced ? 100 : 600);
		return () => clearTimeout(id);
	}, [game, game.finished, level, seed, reduced]);
	const send = (action: BatchBlastAction) => {
		if (disabled || game.match) return;
		prime();
		if (!ready) beginAttempt("batch-blast");
		queueBatchBlastAction(game, action);
		setReady(true);
		setFeedback(null);
		refresh((i) => i + 1);
	};
	function shoot(g: Gap, id = aimId) {
		if (!id || disabled) return;
		send({ type: "shoot", shotId: id, ...g });
		setAimId(null);
		setGap(null);
		setSelected(id);
	}
	function dispatch(id: string) {
		if (disabled) return;
		setSelected(id);
		setAimId(null);
		send({ type: "dispatch", operationId: id });
	}
	function arm() {
		if (disabled || game.match) return;
		if (!shot) {
			notify("Пушка ждёт следующую посылку.");
			return;
		}
		if (game.chain.length >= game.config.chainCapacity) {
			notify("Дорожка заполнена. Отправь группу.");
			return;
		}
		setAimId(shot.id);
		setSelected(null);
		const pair = target.find(
			(t) =>
				t.gap.leftId &&
				t.gap.rightId &&
				game.operations[t.gap.leftId].group === shot.group &&
				game.operations[t.gap.rightId].group === shot.group,
		);
		setGap((pair ?? target.at(-1)!).gap);
		setFeedback(null);
		prime();
	}
	function unarm() {
		setAimId(null);
		setGap(null);
	}
	function down(e: ReactPointerEvent<HTMLButtonElement>) {
		if (e.button !== 0 || disabled) return;
		if (!shot) {
			notify("Пушка ждёт следующую посылку.");
			return;
		}
		gesture.current = {
			id: e.pointerId,
			x: e.clientX,
			y: e.clientY,
			shotId: shot.id,
			dragged: false,
			gap: null,
		};
		e.currentTarget.setPointerCapture(e.pointerId);
		prime();
	}
	function move(e: ReactPointerEvent<HTMLButtonElement>) {
		const g = gesture.current;
		if (!g || g.id !== e.pointerId || disabled) return;
		if (!g.dragged && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 7) return;
		if (!g.dragged) {
			g.dragged = true;
			setAimId(g.shotId);
			setSelected(null);
		}
		const field = panel.current
			?.querySelector(".bb-field")
			?.getBoundingClientRect();
		if (!field) return;
		let best = null,
			min = 38;
		for (const t of target) {
			const x = field.left + (t.x / 360) * field.width,
				y = field.top + (t.y / 330) * field.height,
				d = Math.hypot(x - e.clientX, y - e.clientY);
			if (d < min) {
				best = t;
				min = d;
			}
		}
		g.gap = best?.gap ?? null;
		setGap(g.gap);
	}
	function up(e: ReactPointerEvent<HTMLButtonElement>) {
		const g = gesture.current;
		if (!g || g.id !== e.pointerId) return;
		gesture.current = null;
		if (g.dragged) {
			if (g.gap) shoot(g.gap, g.shotId);
			else unarm();
		} else if (aiming) unarm();
		else arm();
	}
	useEffect(() => {
		if (!paused) return;
		const dialog = panel.current?.querySelector<HTMLElement>('[role="dialog"]');
		const buttons = dialog?.querySelectorAll<HTMLButtonElement>("button");
		if (!buttons?.length) return;
		const lastActive =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		const first = buttons[0],
			last = buttons[buttons.length - 1];
		first.focus();
		const trap = (e: KeyboardEvent) => {
			if (e.key !== "Tab") return;
			if (e.shiftKey && document.activeElement === first) {
				e.preventDefault();
				last.focus();
			} else if (!e.shiftKey && document.activeElement === last) {
				e.preventDefault();
				first.focus();
			}
		};
		document.addEventListener("keydown", trap);
		return () => {
			document.removeEventListener("keydown", trap);
			if (lastActive?.isConnected) lastActive.focus();
		};
	}, [paused]);
	const keyboard = useRef<(e: KeyboardEvent) => void>(() => {});
	keyboard.current = (e) => {
		if (helpOpen || e.repeat || e.ctrlKey || e.altKey || e.metaKey || result)
			return;
		if (e.code === "KeyP" || e.key === "Escape") {
			e.preventDefault();
			if (aiming && !paused && e.key === "Escape") unarm();
			else if (paused) resume();
			else pause();
			return;
		}
		if (disabled || (e.target as HTMLElement)?.matches("input,select,textarea"))
			return;
		if (e.code === "KeyX") {
			e.preventDefault();
			swap();
			return;
		}
		if (e.code === "KeyS") {
			e.preventDefault();
			if (aiming) unarm();
			else arm();
			return;
		}
		if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
			e.preventDefault();
			const delta = e.key === "ArrowLeft" ? -1 : 1;
			if (aiming) {
				const i = target.findIndex((t) => gap && t.key === gapKey(gap));
				setGap(target[(i + delta + target.length) % target.length].gap);
			} else if (game.chain.length) {
				const i = game.chain.indexOf(selected ?? "");
				setSelected(
					game.chain[(i + delta + game.chain.length) % game.chain.length],
				);
			}
			return;
		}
		if (e.code === "Space" && !(e.target as HTMLElement)?.closest("button")) {
			e.preventDefault();
			if (aimId && gap) shoot(gap);
			else if (selected || game.chain.length)
				dispatch(selected ?? game.chain[0]);
		}
		if (e.code === "KeyF") {
			e.preventDefault();
			if (aimId && gap) shoot(gap);
			else if (selected || game.chain.length)
				dispatch(
					selected && game.chain.includes(selected) ? selected : game.chain[0],
				);
		}
	};
	useEffect(() => {
		const key = (e: KeyboardEvent) => keyboard.current(e);
		window.addEventListener("keydown", key);
		return () => window.removeEventListener("keydown", key);
	}, []);
	const reject = game.events
		.filter((e) => e.type === "reject" && e.tick >= game.tick - 9)
		.at(-1)?.message;
	const hint =
		feedback && feedback.until >= game.tick
			? feedback.text
			: (reject ?? tip(game, aiming, selected ?? undefined));
	const shotTick = firstShotTick.current;
	const shotBatch =
		shotTick !== null &&
		game.batches.some((batch) => batch.dispatchedTick >= shotTick);
	const shotDelivered =
		shotTick !== null &&
		game.batches.some(
			(batch) =>
				batch.dispatchedTick >= shotTick &&
				batch.finishTick <= game.tick &&
				batch.operationIds.some(
					(id) => game.operations[id].status === "success",
				),
		);
	const guideStep =
		shotDelivered || game.finished
			? firstBatchSteps.length
			: shotTick !== null
				? 2
				: aiming
					? 1
					: 0;
	const steps =
		guideStep === 2 && !game.match && !shotBatch
			? [
					...firstBatchSteps.slice(0, 2),
					{
						title: "Спаси короткую группу",
						body: "Тройки нет. Нажми на шар на дорожке, чтобы отправить соседние посылки этого цвета вручную.",
					},
				]
			: firstBatchSteps;
	const setting = (key: "sound" | "haptics") =>
		setPrefs(updateBatchProgress((old) => ({ ...old, [key]: !old[key] })));
	return (
		<main className={"bb-world" + (result ? " bb-ended" : "")}>
			<div className="bb-cabinet" ref={panel}>
				<ArcadeTopbar
					title="Batch Blast"
					onHome={onHome}
					backLabel="В игровой зал"
					action={
						<>
							<span className="bb-time">{timer(game.tick)}</span>
							<button
								type="button"
								className="bb-icon"
								data-testid="bb-pause"
								aria-label="Пауза и настройки"
								disabled={game.finished}
								onClick={pause}
							>
								Ⅱ
							</button>
						</>
					}
				/>
				{result ? (
					<Results
                        receipt={!openRecording && <ScoreReceipt seed={game.seed} game="batch-blast" round={level} points={getBatchBlastResult(game).score} />}
						openRecording={openRecording}
						game={game}
						onHome={onHome}
						onRetry={retry}
						onNext={() => onNext(Math.min(6, level + 1) as Level, seed)}
						reduced={reduced}
					/>
				) : (
					<>
						<div className="bb-heading">
							<p className="bb-eyebrow">Уровень {level} из 6</p>
							<h1>{game.config.title}</h1>
						</div>
						<div className="bb-hud" data-testid="bb-hud">
							<span>
								<b>✓ {game.metrics.timelySuccess}</b> /{" "}
								{game.config.arrivals.length} вовремя
							</span>
							<span>
								{game.metrics.comboOperations > 0 &&
									"Комбо " + game.metrics.comboOperations + " · "}
								Цель {Math.round(game.config.medalThresholds.bronze * 100)}%
							</span>
							<div className="bb-goal">
								<progress
									aria-label="Посылки, доставленные вовремя"
									value={game.metrics.timelySuccess}
									max={game.config.arrivals.length}
								/>
								<i
									aria-hidden="true"
									style={{
										left: game.config.medalThresholds.bronze * 100 + "%",
									}}
								/>
							</div>
						</div>
						<Board
							game={game}
							shotGroup={shot?.group}
							aiming={aiming}
							selectedGap={gap}
							selectedChip={selected}
							onSelectGap={setGap}
							onShoot={shoot}
							onSelectChip={setSelected}
							onSend={dispatch}
							blocked={disabled}
							reduced={reduced}
						/>
						<div
							className="bb-load"
							data-testid="bb-processor"
							data-batch-size={b?.operationIds.length ?? 0}
						>
							<span className={"bb-led" + (b ? " busy" : "")} />
							<span>
								{b
									? "Обработка ×" + b.operationIds.length
									: "Обработчик свободен"}
							</span>
							{b && (
								<>
									<progress
										value={game.tick - b.dispatchedTick}
										max={b.finishTick - b.dispatchedTick}
									/>
									<strong>{seconds(b.finishTick - game.tick)} с</strong>
								</>
							)}
						</div>
						<div className="bb-console">
							<div className="bb-slot">
								<span>Вход</span>
								<strong>
									{game.ingress.length}
									<small> / {game.config.ingressCapacity}</small>
								</strong>
								<div className="bb-cap">
									{Array.from(
										{ length: game.config.ingressCapacity },
										(_, i) => (
											<i
												className={i < game.ingress.length ? "on" : ""}
												key={i}
											/>
										),
									)}
								</div>
							</div>
							<button
								type="button"
								data-testid="bb-cannon"
								data-group={shot?.group}
								className={"bb-cannon" + (aiming ? " armed" : "")}
								disabled={disabled || !shot || !!game.match}
								aria-label={
									!shot
										? "Пушка перезаряжается"
										: aiming
											? "Отменить прицеливание"
											: "Прицелиться пушкой"
								}
								aria-pressed={aiming}
								data-id={shot?.id ?? ""}
								onPointerDown={down}
								onPointerMove={move}
								onPointerUp={up}
								onPointerCancel={() => {
									gesture.current = null;
									unarm();
								}}
								onClick={(e) => {
									if (e.detail === 0) {
										if (aiming) unarm();
										else arm();
									}
								}}
							>
								<span className="bb-launcher">
									{shot ? (
										<Glyph group={shot.group} fraction={fraction(shot)} />
									) : (
										<i className="bb-empty">·</i>
									)}
								</span>
								<strong>
									{!shot ? "Дозарядка" : aiming ? "Отмена" : "Прицелиться"}
								</strong>
							</button>
							<button
								type="button"
								className="bb-slot bb-next"
								data-testid="bb-swap"
								disabled={disabled || !next || !!game.match}
								onClick={swap}
								aria-label="Сменить снаряд"
							>
								<span>Запасной</span>
								{next ? (
									<Glyph group={next.group} fraction={fraction(next)} />
								) : (
									<i>—</i>
								)}
								<small>{next ? "Сменить ⇄" : "Пусто"}</small>
							</button>
						</div>
						<div className="bb-hint" data-testid="bb-hint">
							<FirstRoundGuide
								game="batch-blast"
								step={guideStep}
								steps={steps}
								eligible={
									level === 1 &&
									!openRecording &&
									(guideStep === firstBatchSteps.length ||
										(!paused &&
											!reject &&
											!(feedback && feedback.until >= game.tick) &&
											(guideStep !== 0 || !!shot)))
								}
							/>
							<span role="status">{hint}</span>
						</div>
					</>
				)}
				{paused && !game.finished && (
					<section className="bb-curtain" aria-label="Пауза">
						<div
							className="bb-menu"
							role="dialog"
							aria-modal="true"
							aria-labelledby="bb-paused"
						>
							<p className="bb-eyebrow">BATCH BLAST</p>
							<h2 id="bb-paused">Пауза</h2>
							<button
								type="button"
								className="bb-primary"
								data-testid="bb-continue"
								onClick={resume}
							>
								Продолжить
							</button>
							<button
								type="button"
								aria-pressed={slow}
								onClick={() => setSlow(!slow)}
							>
								Темп тренировки <b>{slow ? "×0,5" : "×1"}</b>
							</button>
							<button
								type="button"
								aria-pressed={prefs.sound}
								onClick={() => setting("sound")}
							>
								Звук <b>{prefs.sound ? "вкл" : "выкл"}</b>
							</button>
							{typeof navigator.vibrate === "function" && (
								<button
									type="button"
									aria-pressed={prefs.haptics}
									onClick={() => setting("haptics")}
								>
									Вибрация <b>{prefs.haptics ? "вкл" : "выкл"}</b>
								</button>
							)}
							<p>
								Потяни шар из пушки или нажми на неё, затем на стык. Тап по
								группе отправляет всех соседей одного типа.
							</p>
							<p className="bb-keys">
								S — прицел · X — сменить снаряд · ← → — выбор · F — действие · P
								— пауза
							</p>
							<div className="bb-menu-foot">
								<button type="button" onClick={retry}>
									Сначала
								</button>
								<button type="button" onClick={onHome}>
									В игровой зал
								</button>
							</div>
						</div>
					</section>
				)}
			</div>
		</main>
	);
}
