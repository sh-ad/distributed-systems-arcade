import { useEffect, type Dispatch, type SetStateAction } from "react";
import { stepRetryStorm, type RetryStormState } from "../sim/retryStorm";
export function useWaveClock(
	active: boolean,
	paused: boolean,
	helpOpen: boolean,
	pause: Dispatch<SetStateAction<boolean>>,
	set: Dispatch<SetStateAction<RetryStormState>>,
) {
	useEffect(() => {
		if (!active || paused || helpOpen) return;
		const id = window.setInterval(() => {
			if (!document.hidden) set(stepRetryStorm);
		}, 100);
		return () => clearInterval(id);
	}, [active, paused, helpOpen, set]);
	useEffect(() => {
		if (!active || helpOpen) return;
		const stop = () => pause(true);
		const hidden = () => {
			if (document.hidden) stop();
		};
		const key = (e: KeyboardEvent) => {
			if (e.code === "KeyP" && !e.repeat) {
				e.preventDefault();
				pause((p) => !p);
			}
		};
		window.addEventListener("blur", stop);
		window.addEventListener("keydown", key);
		document.addEventListener("visibilitychange", hidden);
		return () => {
			window.removeEventListener("blur", stop);
			window.removeEventListener("keydown", key);
			document.removeEventListener("visibilitychange", hidden);
		};
	}, [active, helpOpen, pause]);
}
