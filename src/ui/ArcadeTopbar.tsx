import { GameMusic } from "./GameMusic";
import type { ReactNode } from "react";
import { useGameHelp } from "./GameEntry";

type Props = {
	title?: string;
	progress?: string;
	onHome?: () => void;
	action?: ReactNode;
	backLabel?: string;
};

export function ArcadeTopbar({
	title,
	progress,
	onHome,
	action,
	backLabel,
}: Props) {
	const help = useGameHelp();
	return (
		<header className="arcade-topbar">
			{onHome ? (
				<div className="arcade-home-tools">
					<button
						type="button"
						aria-label={backLabel ?? "← Игровой зал"}
						className="arcade-back"
						onClick={onHome}
					>
						<span aria-hidden="true">←</span>{" "}
						<span className="back-copy">Игровой зал</span>
					</button>
					{help && (
						<button
							type="button"
							className="arcade-help"
							aria-label="Как играть"
							title="Как играть"
							onClick={help.show}
						>
							<span aria-hidden="true">?</span>
						</button>
					)}
					{help && <GameMusic game={help.game} />}
				</div>
			) : (
				<strong className="arcade-brand">
					<span className="arcade-mark" aria-hidden="true" />
					<span className="brand-long">Distributed Systems</span> Arcade
				</strong>
			)}
			{title && <strong className="arcade-title">{title}</strong>}
			<div className="arcade-top-actions">
				{progress && <span className="arcade-progress">{progress}</span>}
				{action}
			</div>
		</header>
	);
}
