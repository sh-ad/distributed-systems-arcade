import { useCallback, useEffect, useRef, useState } from "react";
import type { ArcadeGame } from "./gameBriefs";
import exactly from "./music/exactly-once.mp3?inline";
import batch from "./music/batch-blast.mp3?inline";
import retry from "./music/retry-storm.mp3?inline";
import network from "./music/network-sweeper.mp3?inline";
import index from "./music/index-factory.mp3?inline";
import release from "./music/release-manager.mp3?inline";

const tracks: Record<ArcadeGame, string> = {
	"exactly-once": exactly, "batch-blast": batch, "retry-storm": retry,
	"network-sweeper": network, "index-factory": index, "release-manager": release,
};
const preference = "dsa.music.enabled";
let enabled = false;

export function GameMusic({game}: {game: ArcadeGame}) {
	const [on, setOn] = useState(() => {
		try { return localStorage.getItem(preference) === "on"; } catch { return enabled; }
	});
	const audio = useRef<HTMLAudioElement>(null);
	const play = useCallback(() => {
		const el = audio.current;
		if (!el || document.hidden) return;
		el.volume = 0.18;
		void el.play().catch(() => { /* Retry on the next player gesture. */ });
	}, []);
	useEffect(() => {
		const el = audio.current!;
		if (!on) { el.pause(); return; }
		const sync = () => { if (document.hidden) el.pause(); else play(); };
		const unlock = () => { if (el.paused) play(); };
		sync();
		document.addEventListener("visibilitychange", sync);
		window.addEventListener("pointerup", unlock, true);
		window.addEventListener("keydown", unlock, true);
		window.addEventListener("arcade-frame-gesture", unlock);
		window.addEventListener("pageshow", sync);
		return () => {
			el.pause();
			document.removeEventListener("visibilitychange", sync);
			window.removeEventListener("pointerup", unlock, true);
			window.removeEventListener("keydown", unlock, true);
			window.removeEventListener("arcade-frame-gesture", unlock);
			window.removeEventListener("pageshow", sync);
		};
	}, [game, on, play]);
	return <>
		{/* biome-ignore lint/a11y/useMediaCaption: Instrumental background loop with no speech or gameplay cues. */}
		<audio ref={audio} src={tracks[game]} loop preload="none" data-theme={game} />
		<button className="arcade-music" type="button" aria-label="Фоновая музыка" aria-pressed={on}
			title={on ? "Выключить музыку" : "Включить музыку"} onClick={() => {
				enabled = !on;
				try { localStorage.setItem(preference, enabled ? "on" : "off"); } catch { /* Use session preference. */ }
				if (enabled) play(); else audio.current?.pause();
				setOn(enabled);
			}}><span aria-hidden="true">♫</span></button>
	</>;
}
