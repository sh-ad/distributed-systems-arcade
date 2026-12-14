import { useEffect, useState } from "react";
import "./first-round-guide.css";

const games = [
	"release-manager",
	"index-factory",
	"network-sweeper",
	"retry-storm",
	"batch-blast",
	"exactly-once",
] as const;
type Game = (typeof games)[number];
type Step = { title: string; body: string };
const memory = new Set<Game>();
const revisedGuides = new Set<Game>(["exactly-once", "retry-storm", "batch-blast"]);
const storageKey = (game: Game) => `dsa.guide.${revisedGuides.has(game) ? 2 : 1}.${game}`;

function hasFinished(game: Game) {
	try {
		return (
			memory.has(game) || localStorage.getItem(storageKey(game)) === "done"
		);
	} catch {
		return memory.has(game);
	}
}

function finish(game: Game) {
	memory.add(game);
	try {
		localStorage.setItem(storageKey(game), "done");
	} catch {
		// File and private sessions can still dismiss the guide on this page.
	}
}

export function resetFirstRoundGuides() {
	memory.clear();
	try {
		for (const game of games) localStorage.removeItem(storageKey(game));
	} catch {
		// There may be no persistent storage.
	}
}

export function FirstRoundGuide({
	game,
	steps,
	step,
	eligible = true,
}: {
	game: Game;
	steps: readonly Step[];
	step: number;
	eligible?: boolean;
}) {
	const [finished, setFinished] = useState(() => hasFinished(game));
	const complete = eligible && step >= steps.length;
	useEffect(() => {
		if (complete && !finished) {
			finish(game);
			setFinished(true);
		}
	}, [complete, finished, game]);

	const current = steps[step];
	if (!eligible || finished || !current) return null;
	return (
		<section
			className="first-round-guide"
			aria-label="Обучение"
			data-testid="first-round-guide"
			data-step={step + 1}
		>
			<div
				className="first-round-guide__text"
				aria-live="polite"
				aria-atomic="true"
			>
				<div className="first-round-guide__heading">
					<span className="first-round-guide__count">
						Обучение · {step + 1} из {steps.length}
					</span>
					<strong>{current.title}</strong>
				</div>
				<p>{current.body}</p>
			</div>
			<button
				type="button"
				className="first-round-guide__skip"
				onKeyDown={(event) => {
					if (event.key === " ") event.stopPropagation();
				}}
				onClick={() => {
					finish(game);
					setFinished(true);
				}}
			>
				Пропустить обучение
			</button>
		</section>
	);
}
