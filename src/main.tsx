import { freshSeed, launchSeed, readCheckpoint, nextScenarioSeed } from "./attemptSeed";
import { PlayerEntry } from "./PlayerEntry";
import { ScoreReceipt } from "./ScoreReceipt";
import { GameEntry } from "./ui/GameEntry";
import { ArcadeTopbar } from "./ui/ArcadeTopbar";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { readRelease } from "./releaseProgress";
import { Review } from "./Review";
import { GameBoard } from "./GameBoard";
import { ReleaseManager } from "./ReleaseManager";
import {
	isReleaseLevel,
	type Level as ReleaseLevel,
} from "./sim/releaseManager";
import { NetworkSweeper } from "./NetworkSweeper";
import { RetryStorm } from "./RetryStorm";
import { BatchBlast } from "./BatchBlast";
import type { BatchBlastLevel } from "./batch/levelConfig";
import { IndexStation } from "./IndexStation";
import { Hub } from "./Hub";
import type { Level as RetryLevel } from "./retry/campaign";
import { roundLevels, decide, nextDelivery, explain, initExactlyOnce, getResult, type ExactlyOnceState, type Decision, type Level } from "./sim/exactlyOnce";
import {
	emptyProfile,
	readProfile,
	storeProfile,
	tapeOf,
	rebuild,
	type Tape,
	type Mode,
} from "./profile";
import "./shell.css";
import "./ui/arcade-shell.css";
const params = new URLSearchParams(
	location.protocol === "file:" ? location.hash.slice(1) : location.search,
);
function setRoute(query: string) {
	const url = new URL(location.href);
	if (url.protocol === "file:") url.hash = query;
	else url.search = query;
	history.replaceState(null, "", url.href);
}
const initialLevel = Number(params.get("level"));
const gameName = params.get("game") ?? "";
const lastTape = gameName === "exactly-once" ? readProfile().last : undefined;
const lastRelease = gameName === "release-manager" && params.has("resume") ? readRelease().last : undefined;
const requestedSeed = Number(params.get("seed"));
const scenario = lastTape && !rebuild(lastTape).finished && lastTape.level === initialLevel && lastTape.seed === requestedSeed && lastTape.mode === (params.get("mode") === "challenge" ? "испытание" : "практика")
	? lastTape.seed : lastRelease && lastRelease.level === initialLevel && lastRelease.seed === requestedSeed
	? lastRelease.seed : params.get("replay") === "last" ? requestedSeed >>> 0 : gameName === "exactly-once" || gameName === "release-manager" ? nextScenarioSeed(gameName, initialLevel) : launchSeed(gameName, initialLevel, params.get("attempt"));
const direct = [1, 2, 3, 4, 5, 6].includes(initialLevel);
const directExactly = roundLevels.includes(initialLevel as Level);
const initial = () =>
	initExactlyOnce(scenario, directExactly ? (initialLevel as Level) : 1);
const tone = { ctx: null as AudioContext | null };
async function beep(high: boolean) {
	try {
		tone.ctx ??= new AudioContext();
		const ctx = tone.ctx;
		if (ctx.state !== "running") await ctx.resume();
		const o = ctx.createOscillator(),
			g = ctx.createGain();
		o.type = "square";
		o.frequency.value = high ? 590 : 180;
		g.gain.setValueAtTime(0.025, ctx.currentTime);
		g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.075);
		o.connect(g);
		g.connect(ctx.destination);
		o.start();
		o.stop(ctx.currentTime + 0.08);
	} catch {
		/* sound is optional */
	}
}
function navigateBatch(level?: BatchBlastLevel, seed?: number, recording = false) {
	const active = readCheckpoint<{level:number; finished:boolean}>("batch-blast");
	const launch = readCheckpoint<{ticket:string | null}>("launch.batch-blast");
	const ticket = seed ?? (active?.level === level && !active?.finished ? launch?.ticket : freshSeed());
	const query = new URLSearchParams({game:"batch-blast",level:String(level ?? 1)});
	if (recording) { query.set("replay","last"); query.set("seed",String(seed)); }
	else if (ticket != null) query.set("attempt",String(ticket));
	setRoute(level ? query.toString() : "");
	location.reload();
}
function navigateRetry(level?: RetryLevel, seed?: number) {
	const query = new URLSearchParams({game:"retry-storm"});
	if (level) query.set("level",String(level));
	const active = readCheckpoint<{level:number; phase:string}>("retry-storm");
	const launch = readCheckpoint<{ticket:string | null}>("launch.retry-storm");
	const ticket = seed ?? (active?.level === level && active?.phase !== "results" ? launch?.ticket : freshSeed());
	if (ticket != null) query.set("attempt",String(ticket));
	setRoute(query.toString()); location.reload();
}
function returnToHub() {
	setRoute("");
	location.reload();
}
function App() {
	const game = params.get("game");
	switch (game) {
		case "retry-storm":
			return <GameEntry game={game} onHome={returnToHub}>
				<RetryStorm level={direct ? initialLevel as RetryLevel : undefined} seed={scenario}
					onHome={returnToHub} onLevel={navigateRetry} sound={() => beep(true)} />
			</GameEntry>;
		case "index-factory":
			return <GameEntry game={game} onHome={returnToHub}>
				<IndexStation seed={scenario} home={returnToHub} />
			</GameEntry>;
		case "network-sweeper":
			return <GameEntry game={game} onHome={returnToHub}><NetworkSweeper onHome={returnToHub} /></GameEntry>;
		case "batch-blast":
			return <GameEntry game={game} onHome={returnToHub}>
				<BatchBlast openRecording={params.get("replay") === "last"}
					level={direct ? (initialLevel as BatchBlastLevel) : 1} seed={scenario}
					onHome={returnToHub} onNext={navigateBatch} />
			</GameEntry>;
		default:
			return <LobbyRouter />;
	}
}
type ReleaseEntry = { level: ReleaseLevel; seed: number; resume: boolean };
type StartRelease = (
	level: ReleaseLevel,
	seed?: number,
	resume?: boolean,
) => void;
function LobbyRouter() {
	const [entry, setEntry] = useState<ReleaseEntry | "initial" | "hub">(() =>
		params.get("game") === "release-manager"
			? {
					level: isReleaseLevel(initialLevel) ? initialLevel : 1,
					seed: scenario,
					resume: lastRelease?.level === initialLevel && lastRelease.seed === scenario,
				}
			: "initial",
	);
	useEffect(() => {
		if (typeof entry === "object") {
			setRoute(
				`game=release-manager&level=${entry.level}&seed=${entry.seed}&resume=1`,
			);
		}
		if (entry !== "initial") window.scrollTo(0, 0);
	}, [entry]);
	const startRelease: StartRelease = (level, seed = nextScenarioSeed("release-manager", level), resume = false) =>
		setEntry({ level, seed, resume });
	if (typeof entry === "object") {
		const onHome = () => {
			setRoute("");
			setEntry("hub");
		};
		return (
			<GameEntry game="release-manager" onHome={onHome}>
				<ReleaseManager key={entry.level + "-" + entry.seed} {...entry} onHome={onHome} onNext={startRelease} />
			</GameEntry>
		);
	}
	return (
		<Arcade
			startRelease={startRelease}
			openLinkedGame={entry === "initial" && directExactly}
		/>
	);
}
function Arcade({
	startRelease,
	openLinkedGame,
}: {
	startRelease: StartRelease;
	openLinkedGame: boolean;
}) {
	const [profile, setProfile] = useState(readProfile);
	const [page, setPage] = useState<"hub" | "play" | "replay">(
		openLinkedGame ? "play" : "hub",
	);
	const [mode, setMode] = useState<Mode>(
		params.get("mode") === "challenge" ? "испытание" : "практика",
	);
	const [game, setGame] = useState(() => {
		const last = profile.last;
		if (
			directExactly &&
			last &&
			last.level === initialLevel &&
			last.seed === scenario &&
			last.mode === mode
		)
			return rebuild(last);
		return initial();
	});
	useEffect(() => {
		if (page === "play" && !game.decisions.length) {
			const profile = readProfile();
			storeProfile({...profile, last:tapeOf(game, mode)});
		}
		if (page === "play") setRoute("game=exactly-once&level=" + game.level + "&seed=" + game.seed + (mode === "испытание" ? "&mode=challenge" : ""));
	}, [game.level, game.seed, page, mode]);
	const [archived, setArchived] = useState<Tape | null>(null);
	const home = () => {
		setPage("hub");
		setRoute("");
	};
	const open = (s: ExactlyOnceState, m: Mode = "практика") => {
		setMode(m);
		commit(s, m);
		setPage("play");
		setArchived(null);
		setRoute(
			"game=exactly-once&level=" +
				s.level +
				"&seed=" +
				s.seed +
				(m === "испытание" ? "&mode=challenge" : ""),
		);
		window.scrollTo(0, 0);
	};
	const start = (
		level: Level,
		seed = nextScenarioSeed("exactly-once", level),
		m: Mode = "практика",
	) => open(initExactlyOnce(seed, level), m);
	function commit(state: ExactlyOnceState, selectedMode: Mode) {
		const tape = tapeOf(state, selectedMode);
		const next = { ...profile, last: tape };
		if (state.finished) {
			const result = getResult(state);
			if (!result.success)
				next.failures = { ...profile.failures, [state.level]: tape };
			const key = [state.level, state.seed, selectedMode].join("-");
			if (!profile.awards[key] || result.score > profile.awards[key].score) {
				const sample =
					state.decisions.find((d) => !d.correct) ??
					state.decisions.find((d) => d.alreadyPaid) ??
					state.decisions[0];
				next.awards = {
					...profile.awards,
					[key]: {
						level: state.level,
						seed: state.seed,
						mode: selectedMode,
						score: result.score,
						medal: result.success ? "gold" : "bronze",
						incident: explain(sample),
					},
				};
			}
		}
		storeProfile(next);
		setProfile(next);
		setGame(state);
	}
	if (page === "hub")
		return (
			<Hub
				profile={profile}
				start={start}
				startRelease={startRelease}
				startRetry={navigateRetry}
				startNetwork={() => {
					setRoute("game=network-sweeper&level=8&seed=8");
					location.reload();
				}}
				startIndex={() => {
					setRoute("game=index-factory");
					location.reload();
				}}
				startBatch={navigateBatch}
				challenge={() => start(6, undefined, "испытание")}
				reviewFailure={(t) => {
					setArchived(t);
					setPage("replay");
				}}
				resume={() => {
					if (profile.last) open(rebuild(profile.last), profile.last.mode);
				}}
				reset={() => {
					const p = emptyProfile();
					storeProfile(p);
					setProfile(p);
				}}
			/>
		);
	const s = page === "replay" && archived ? rebuild(archived) : game;
	const currentMode = page === "replay" && archived ? archived.mode : mode;
	const change = (action: Decision) => {
		if (game.feedback || game.finished) return;
		const next = decide(game, action);
		if (!profile.muted) beep(next.decisions.at(-1)!.correct);
		commit(next, mode);
	};
	return (
		<GameEntry game="exactly-once" onHome={home}>
			<main className="eo-station">
				<ArcadeTopbar
					title="Exactly Once"
					onHome={home}
					progress={currentMode}
					action={
						<button
							type="button"
							aria-pressed={!profile.muted}
							onClick={() => {
								const next = { ...profile, muted: !profile.muted };
								storeProfile(next);
								setProfile(next);
							}}
						>
							Звук {profile.muted ? "выкл." : "вкл."}
						</button>
					}
				/>
				{s.finished ? (
					<Review
                        receipt={page === "play" && <ScoreReceipt seed={s.seed} game="exactly-once" round={s.level} points={getResult(s).score} />}
						game={s}
						onHome={home}
						onRetry={() => start(s.level, undefined, currentMode)}
						onNext={
							s.level < roundLevels.length && currentMode === "практика"
								? () => start((s.level + 1) as Level)
								: undefined
						}
					/>
				) : (
					<GameBoard
						game={s}
						mode={currentMode}
						onDecision={change}
						onNext={() => commit(nextDelivery(game), mode)}
					/>
				)}
			</main>
		</GameEntry>
	);
}
createRoot(document.getElementById("root")!).render(<PlayerEntry><App /></PlayerEntry>);
