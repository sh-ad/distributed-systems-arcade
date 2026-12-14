import {
	createContext,
	useContext,
	useEffect,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { gameBriefs, type ArcadeGame } from "./gameBriefs";
import "./game-entry.css";

const helpContext = createContext<{ game: ArcadeGame; open: boolean; show: () => void } | null>(
	null,
);
export const useGameHelp = () => useContext(helpContext);
export const useGameHelpOpen = () => useGameHelp()?.open ?? false;
const seen = new Set<ArcadeGame>();
const key = (game: ArcadeGame) => "dsa.intro.1." + game;
function hasRead(game: ArcadeGame) {
	try {
		return seen.has(game) || localStorage.getItem(key(game)) === "done";
	} catch {
		return seen.has(game);
	}
}
export function clearGameIntros() {
	seen.clear();
	try {
		for (const game of Object.keys(gameBriefs) as ArcadeGame[])
			localStorage.removeItem(key(game));
	} catch {
		/* Storage is optional. */
	}
}
export function GameEntry({
	game,
	children,
	onHome,
}: {
	game: ArcadeGame;
	children: ReactNode;
	onHome: () => void;
}) {
	const [started, setStarted] = useState(() => hasRead(game));
	const [open, setOpen] = useState(!started);
	const dialog = useRef<HTMLDialogElement>(null);
	const brief = gameBriefs[game];
	useEffect(() => {
		const el = dialog.current;
		if (!open || !el) return;
		const opener = document.activeElement;
		el.showModal();
		el.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
		el.scrollTop = 0;
		return () => {
			el.close();
			if (
				opener instanceof HTMLButtonElement &&
				opener.classList.contains("arcade-help") &&
				opener.isConnected
			)
				opener.focus();
		};
	}, [open]);
	function enter() {
		if (!started) {
			seen.add(game);
			try {
				localStorage.setItem(key(game), "done");
			} catch {
				/* Private browsing. */
			}
			setStarted(true);
		}
		setOpen(false);
	}
	return (
		<helpContext.Provider value={{ game, open, show: () => setOpen(true) }}>
			{started ? (
				children
			) : (
				<div className="game-entry-wait" aria-hidden="true" />
			)}
			{open && (
				<dialog
					ref={dialog}
					className={`game-intro station-${brief.art}`}
					aria-labelledby="game-intro-title"
					data-testid="game-intro"
					data-game={game}
					onKeyDown={(event) => event.stopPropagation()}
					onKeyUp={(event) => event.stopPropagation()}
					onCancel={(event) => {
						event.preventDefault();
						if (started) setOpen(false);
						else onHome();
					}}
				>
					<div className="game-intro-identity">
						<div
							className="game-intro-art station-preview"
							aria-hidden="true"
						/>
						<h1 id="game-intro-title" tabIndex={-1}>{brief.name}</h1>
					</div>
					<div className="game-intro-content">
						<p className="game-intro-goal">{brief.goal}</p>
						<h2>Как играть</h2>
						<ul>
							{brief.moves.map((move) => (
								<li key={move}>{move}</li>
							))}
						</ul>
						<section className="game-intro-book" aria-label="Главы книги">
							<h2>
								По книге Клеппмана <span>1-е издание</span>
							</h2>
							{brief.reading.map((chapter) => (
								<p key={chapter}>{chapter}</p>
							))}
							<p className="game-intro-connection">{brief.connection}</p>
						</section>
						<div className="game-intro-buttons">
							<button
								type="button"
								className="game-intro-enter"
								onClick={enter}
							>
								{started ? "Вернуться к игре" : "Начать игру"}
							</button>
							{!started && (
								<button
									type="button"
									className="game-intro-exit"
									onClick={onHome}
								>
									В игровой зал
								</button>
							)}
						</div>
					</div>
				</dialog>
			)}
		</helpContext.Provider>
	);
}
